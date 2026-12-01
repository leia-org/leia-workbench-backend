import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import express from 'express';
import jwt from 'jsonwebtoken';

vi.mock('../src/repositories/v1/ReplicationRepository.js', () => ({
  default: {
    findById: vi.fn(),
    checkSharedAccess: vi.fn(),
    update: vi.fn(),
    regenerateCode: vi.fn(),
    toggleIsRepeatable: vi.fn(),
  },
}));
vi.mock('../src/repositories/v1/SessionRepository.js', () => ({
  default: { findById: vi.fn(), update: vi.fn(), hasReplicationStarted: vi.fn() },
}));
vi.mock('../src/services/v1/ManagerService.js', () => ({ default: { findExperimentById: vi.fn() } }));
vi.mock('../src/services/v1/TestRunService.js', () => ({ default: {} }));
vi.mock('../src/utils/logger.js', () => ({
  default: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import replicationRepository from '../src/repositories/v1/ReplicationRepository.js';
import sessionRepository from '../src/repositories/v1/SessionRepository.js';
import managerService from '../src/services/v1/ManagerService.js';
import replicationRoutes from '../src/routes/v1/replicationRoutes.js';
import { auth } from '../src/middlewares/auth.js';
import errorHandler from '../src/middlewares/errorHandler.js';

let server, baseUrl, replications, sessions;
const secret = 'share-link-scope-regression-secret';
const shareQuery = '?token=valid-share-token';
const bearer = (id, role = 'advanced') => ({
  Authorization: `Bearer ${jwt.sign({ id, role }, secret, { expiresIn: '5m' })}`,
});
const patch = (path, body, headers = {}) =>
  fetch(`${baseUrl}/api/v1/replications/${path}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

// What the share link must not reach: it is absent from the shared view of the
// frontend and reserved to the owner and administrators.
const reserved = [
  ['language', 'rep-1/language', { language: 'spanish' }],
  ['experiment', 'rep-1/experiment', { experiment: 'a'.repeat(24) }],
  ['session score', 'rep-1/sessions/sess-1/score', { score: 10 }],
];

beforeAll(async () => {
  const app = express();
  app.use(express.json(), auth);
  app.use('/api/v1/replications', replicationRoutes);
  app.use(errorHandler);
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('JWT_SECRET', secret);
  vi.stubEnv('JWT_ISSUER', '');
  vi.stubEnv('JWT_AUDIENCE', '');

  replications = {
    'rep-1': { id: 'rep-1', name: 'Shared replication', user: 'owner', experiment: { user: 'owner' } },
    'rep-2': { id: 'rep-2', name: 'Other replication', user: 'someone-else', experiment: { user: 'someone-else' } },
  };
  sessions = {
    'sess-1': { id: 'sess-1', replication: 'rep-1', score: 50 },
    'sess-other': { id: 'sess-other', replication: 'rep-2', score: 50 },
  };

  replicationRepository.findById.mockImplementation(async (id) => replications[id] ?? null);
  replicationRepository.checkSharedAccess.mockImplementation(
    async (id, token) => id === 'rep-1' && token === 'valid-share-token'
  );
  replicationRepository.update.mockImplementation(async (id, data) => ({ ...replications[id], ...data }));
  replicationRepository.regenerateCode.mockImplementation(async (id) => ({ ...replications[id], code: 'new-code' }));
  replicationRepository.toggleIsRepeatable.mockImplementation(async (id) => ({
    ...replications[id],
    isRepeatable: true,
  }));
  sessionRepository.findById.mockImplementation(async (id) => sessions[id] ?? null);
  sessionRepository.update.mockImplementation(async (id, data) => (sessions[id] ? { ...sessions[id], ...data } : null));
});
afterEach(() => vi.unstubAllEnvs());

const expectNothingWritten = () => {
  expect(replicationRepository.update).not.toHaveBeenCalled();
  expect(sessionRepository.update).not.toHaveBeenCalled();
  expect(managerService.findExperimentById).not.toHaveBeenCalled();
};

describe('What a share link can change in its replication', () => {
  test.each([
    ['regenerate-code', undefined],
    ['toggle-repeatable', undefined],
    ['duration', { duration: 1800 }],
  ])('it still manages the replication: %s', async (action, body) => {
    const res = await patch(`rep-1/${action}${shareQuery}`, body);
    expect(res.status).toBe(200);
    expect((await res.json()).id).toBe('rep-1');
  });

  test.each(reserved)('it cannot change the %s', async (_label, path, body) => {
    const res = await patch(`${path}${shareQuery}`, body);
    expect(res.status).toBe(403);
    expectNothingWritten();
  });

  test.each(reserved)('it does not let another account change the %s', async (_label, path, body) => {
    const res = await patch(`${path}${shareQuery}`, body, bearer('other-user'));
    expect(res.status).toBe(403);
    expectNothingWritten();
  });

  test('the owner and administrators keep the reserved changes', async () => {
    const language = await patch('rep-1/language', { language: 'spanish' }, bearer('owner'));
    expect(language.status).toBe(200);
    expect(replicationRepository.update).toHaveBeenCalledExactlyOnceWith('rep-1', { language: 'spanish' });

    const ownerScore = await patch('rep-1/sessions/sess-1/score', { score: 10 }, bearer('owner'));
    expect(ownerScore.status).toBe(200);
    expect(await ownerScore.json()).toMatchObject({ id: 'sess-1', score: 10 });

    const adminScore = await patch('rep-1/sessions/sess-1/score', { score: 20 }, bearer('admin-1', 'admin'));
    expect(adminScore.status).toBe(200);
    expect(sessionRepository.update).toHaveBeenLastCalledWith('sess-1', { score: 20 });
  });
});

describe('Session scores stay inside their replication', () => {
  test.each([
    ['its owner', bearer('owner')],
    ['an administrator', bearer('admin-1', 'admin')],
  ])('a replication does not give %s the sessions of another one', async (_label, headers) => {
    const res = await patch('rep-1/sessions/sess-other/score', { score: 0 }, headers);
    expect(res.status).toBe(404);
    expect(sessionRepository.update).not.toHaveBeenCalled();
  });

  test('an unknown session is reported as not found', async () => {
    const res = await patch('rep-1/sessions/missing/score', { score: 0 }, bearer('owner'));
    expect(res.status).toBe(404);
    expect(sessionRepository.update).not.toHaveBeenCalled();
  });
});

describe('Renaming a replication', () => {
  const rename = (headers, query = '') => patch(`rep-1/name${query}`, { name: 'Renamed' }, headers);

  test.each([
    ['its owner', bearer('owner')],
    ['an administrator', bearer('admin-1', 'admin')],
  ])('%s renames it', async (_label, headers) => {
    const res = await rename(headers);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: 'rep-1', name: 'Renamed' });
  });

  test.each([
    ['on its own', ''],
    ['holding the share link', shareQuery],
  ])('another advanced account cannot rename it %s', async (_label, query) => {
    const res = await rename(bearer('other-user'), query);
    expect(res.status).toBe(403);
    expect(replicationRepository.update).not.toHaveBeenCalled();
  });

  test('the share link alone cannot rename it', async () => {
    const res = await rename({}, shareQuery);
    expect(res.status).toBe(403);
    expect(replicationRepository.update).not.toHaveBeenCalled();
  });
});
