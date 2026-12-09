import { describe, expect, test, beforeEach, vi } from 'vitest';
import { createEventBuffer } from '../src/services/v1/EventBuffer.js';

// Temporizador manual: el búfer solo programa un vaciado a la vez.
function manualTimer() {
  let pending = null;
  return {
    setTimer: vi.fn((callback, ms) => {
      pending = { callback, ms };
      return pending;
    }),
    clearTimer: vi.fn(() => {
      pending = null;
    }),
    get pending() {
      return pending;
    },
    async fire() {
      const current = pending;
      pending = null;
      current?.callback();
      // Deja terminar el vaciado encadenado.
      await new Promise((resolve) => setImmediate(resolve));
    },
  };
}

const event = (id) => ({ clientEventId: id, type: 'page_leave' });
const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

let timer;
let store;
let buffer;

beforeEach(() => {
  vi.clearAllMocks();
  timer = manualTimer();
  store = vi.fn().mockResolvedValue(undefined);
  buffer = createEventBuffer({ store, flushMs: 2000, flushAt: 5, maxBuffered: 8, ...timer, log });
});

describe('EventBuffer', () => {
  test('acumula y escribe al cumplirse la ventana, agrupado por sesión', async () => {
    const receivedAt = new Date('2026-12-05T10:00:00.000Z');
    buffer.enqueue('s1', [event('a')], { sentAt: '2026-12-05T09:59:59.000Z', receivedAt });
    buffer.enqueue('s2', [event('b')], { receivedAt });
    buffer.enqueue('s1', [event('c')], { receivedAt });

    expect(store).not.toHaveBeenCalled();
    expect(timer.setTimer).toHaveBeenCalledTimes(1);
    expect(timer.pending.ms).toBe(2000);

    await timer.fire();

    expect(store).toHaveBeenCalledTimes(2);
    expect(store).toHaveBeenCalledWith('s1', [
      { event: event('a'), sentAt: '2026-12-05T09:59:59.000Z', receivedAt, attempts: 0 },
      { event: event('c'), sentAt: undefined, receivedAt, attempts: 0 },
    ]);
    expect(store).toHaveBeenCalledWith('s2', [expect.objectContaining({ event: event('b') })]);
    expect(buffer.size).toBe(0);
    // Sin nada pendiente no queda ningún vaciado programado.
    expect(timer.pending).toBeNull();
  });

  test('escribe sin esperar cuando se acumulan bastantes eventos', async () => {
    buffer.enqueue('s1', ['a', 'b', 'c', 'd', 'e'].map(event));
    await buffer.flush();

    expect(store).toHaveBeenCalledTimes(1);
    expect(store.mock.calls[0][1]).toHaveLength(5);
  });

  test('con el búfer lleno descarta lo que sobra y lo dice', async () => {
    const result = buffer.enqueue('s1', ['a', 'b', 'c', 'd'].map(event));
    expect(result).toEqual({ accepted: 4, dropped: 0 });
    // Se vacía en cuanto llega a 5; para llenarlo, la escritura no termina.
    let release;
    store.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
    buffer.enqueue('s1', [event('e')]);
    await new Promise((resolve) => setImmediate(resolve));

    const overflow = buffer.enqueue('s2', ['f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o'].map(event));
    expect(overflow).toEqual({ accepted: 8, dropped: 2 });

    release();
    await buffer.flush();
    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining('dropped 2'));
  });

  test('un fallo de la base de datos se reintenta una vez y después se pierde', async () => {
    store.mockRejectedValue(new Error('connection lost'));
    buffer.enqueue('s1', [event('a')]);

    await buffer.flush();
    expect(store).toHaveBeenCalledTimes(1);
    expect(buffer.size).toBe(1);

    await buffer.flush();
    expect(store).toHaveBeenCalledTimes(2);
    expect(store.mock.calls[1][1][0].attempts).toBe(1);
    expect(buffer.size).toBe(0);
    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining('Lost 1'));
  });

  test('una sesión que no existe o no admite eventos se descarta sin reintentar', async () => {
    store.mockRejectedValue(Object.assign(new Error('Session not found'), { statusCode: 404 }));
    buffer.enqueue('s1', [event('a')]);

    await buffer.flush();

    expect(buffer.size).toBe(0);
    expect(log.warn).not.toHaveBeenCalled();
  });

  test('los vaciados no se solapan', async () => {
    let release;
    store.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
    buffer.enqueue('s1', [event('a')]);
    const first = buffer.flush();
    await new Promise((resolve) => setImmediate(resolve));

    buffer.enqueue('s1', [event('b')]);
    const second = buffer.flush();
    await new Promise((resolve) => setImmediate(resolve));
    expect(store).toHaveBeenCalledTimes(1);

    release();
    await Promise.all([first, second]);
    expect(store).toHaveBeenCalledTimes(2);
    expect(store.mock.calls[1][1][0].event).toEqual(event('b'));
  });

  test('al cerrar escribe lo pendiente y lo que llegue después no espera la ventana', async () => {
    buffer.enqueue('s1', [event('a')]);
    await buffer.close();
    expect(store).toHaveBeenCalledTimes(1);

    buffer.enqueue('s1', [event('b')]);
    expect(timer.pending.ms).toBe(0);
  });
});
