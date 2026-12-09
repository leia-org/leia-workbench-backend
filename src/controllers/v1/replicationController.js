import { ownsReplication as isReplicationOwner } from '../../utils/replicationOwnership.js';
import ReplicationService from '../../services/v1/ReplicationService.js';
import SessionService from '../../services/v1/SessionService.js';
import TestRunService from '../../services/v1/TestRunService.js';
import EventService from '../../services/v1/EventService.js';
import { isInteractionEventsEnabled } from '../../config/features.js';
import mongoose from 'mongoose';
import {
  createReplicationValidator,
  updateReplicationNameValidator,
  updateReplicationDurationValidator,
  updateReplicationExperimentValidator,
  updateReplicationLeiaRunnerConfigurationValidator,
  updateReplicationFormValidator,
  updateSessionScoreValidator,
  updateStagePreviousConversationValidator,
  updateLeiaPreviousStageViewValidator,
  updateDataUsageValidator,
} from '../../validators/v1/replicationValidator.js';


export const createReplication = async (req, res, next) => {
  try {
    const value = await createReplicationValidator.validateAsync(req.body, {
      abortEarly: false,
    });
    const newReplication = await ReplicationService.create(
      value,
      req.headers.authorization,
      req.auth.payload.id
    );
    res.status(201).json(newReplication);
  } catch (err) {
    next(err);
  }
};

export const getReplicationById = async (req, res, next) => {
  try {
    const replication =  req.replication;
    res.json(replication);
  } catch (err) {
    next(err);
  }
};

export const updateDataUsage = async (req, res, next) => {
  try {
    if (!req.canManageReplication) {
      return res.status(403).json({ error: 'Only the replication owner or an administrator can change data usage settings' });
    }
    const { dataUsageConfig } = await updateDataUsageValidator.validateAsync(req.body);
    res.json(await ReplicationService.updateDataUsage(req.params.id, dataUsageConfig));
  } catch (error) {
    next(error);
  }
};

export const getAllReplicationsByQuery = async (req, res, next) => {
  try {
    const {
      lastReplicationId,
      text,
      orderBy,
      lastValue,
      active,
      repeatable,
      timed,
    } = req.query;
    const [sortBy, direction] = typeof orderBy === 'string' ? orderBy.split(',') : ['updated', 'desc'];
    const allowedSortFields = ['name', 'updated', 'created', 'code', 'status'];
    const isBooleanFilter = (value) => value === undefined || ['true', 'false'].includes(value);
    if (
      (lastReplicationId !== undefined && !mongoose.isValidObjectId(lastReplicationId)) ||
      (text !== undefined && typeof text !== 'string') ||
      (orderBy !== undefined && typeof orderBy !== 'string') ||
      !allowedSortFields.includes(sortBy) ||
      !['asc', 'desc'].includes(direction) ||
      !isBooleanFilter(active) ||
      !isBooleanFilter(repeatable) ||
      !isBooleanFilter(timed) ||
      (lastReplicationId !== undefined && lastValue === undefined)
    ) {
      throw Object.assign(new Error('Invalid replication filter'), { statusCode: 400 });
    }

    const options = {
      lastReplicationId,
      text,
      orderBy: `${sortBy},${direction}`,
      lastValue,
      active: active === undefined ? undefined : active === 'true',
      repeatable: repeatable === undefined ? undefined : repeatable === 'true',
      timed: timed === undefined ? undefined : timed === 'true',
    };
    if (req.auth.payload.role === 'admin') {
      const replications = await ReplicationService.findAll(options);
      res.json(replications);
    }
    else {
      const replications = await ReplicationService.findAllByUser(req.auth?.payload?.id, options);
      res.json(replications);
    }
  } catch (err) {
    next(err);
  }
};

export const updateReplicationName = async (req, res, next) => {
  try {
    const value = await updateReplicationNameValidator.validateAsync(req.body, {
      abortEarly: false,
    });
    const updatedReplication = await ReplicationService.updateName(req.params.id, value.name);
    res.json(updatedReplication);
  } catch (err) {
    next(err);
  }
};

export const regenerateReplicationCode = async (req, res, next) => {
  try {
    const updatedReplication = await ReplicationService.regenerateCode(req.params.id);
    res.json(updatedReplication);
  } catch (err) {
    next(err);
  }
};

export const regenerateReplicationShareToken = async (req, res, next) => {
  try {
    const replication = await ReplicationService.findById(req.params.id);
    if (!replication) {
      const error = new Error('Replication not found');
      error.statusCode = 404;
      throw error;
    }
    const ownsReplication = req.auth.payload.role === 'admin' || isReplicationOwner(replication, req.auth.payload);
    if (!ownsReplication) {
      const error = new Error('Unauthorized: You do not have permission to regenerate the share token for this replication');
      error.statusCode = 403;
      throw error;
    }
    const updatedReplication = await ReplicationService.regenerateShareToken(req.params.id);
    res.json(updatedReplication);
  } catch (err) {
    next(err);
  }
};

export const toggleReplicationIsActive = async (req, res, next) => {
  try {
    const updatedReplication = await ReplicationService.toggleIsActive(req.params.id);
    res.json(updatedReplication);
  } catch (err) {
    next(err);
  }
};

export const toggleReplicationIsShared = async (req, res, next) => {
  try {
    const replication = await ReplicationService.findById(req.params.id);
    if (!replication) {
      const error = new Error('Replication not found');
      error.statusCode = 404;
      throw error;
    }
    const ownsReplication = req.auth.payload.role === 'admin' || isReplicationOwner(replication, req.auth.payload);
    if (!ownsReplication) {
      const error = new Error('Unauthorized: You do not have permission to toggle the shared status for this replication');
      error.statusCode = 403;
      throw error;
    }
    const updatedReplication = await ReplicationService.toggleIsShared(req.params.id);
    res.json(updatedReplication);
  } catch (err) {
    next(err);
  }
};

export const toggleReplicationIsRepeatable = async (req, res, next) => {
  try {
    const updatedReplication = await ReplicationService.toggleIsRepeatable(req.params.id);
    res.json(updatedReplication);
  } catch (err) {
    next(err);
  }
};

export const updateReplicationDuration = async (req, res, next) => {
  try {
    const value = await updateReplicationDurationValidator.validateAsync(req.body, { abortEarly: false });
    const updatedReplication = await ReplicationService.updateDuration(req.params.id, value.duration);
    res.json(updatedReplication);
  } catch (err) {
    next(err);
  }
};

export const updateReplicationExperiment = async (req, res, next) => {
  try {
    const value = await updateReplicationExperimentValidator.validateAsync(req.body, { abortEarly: false });
    const updatedReplication = await ReplicationService.updateExperiment(
      req.params.id,
      value.experiment,
      req.headers.authorization
    );
    res.json(updatedReplication);
  } catch (err) {
    next(err);
  }
};

export const updateReplicationLeiaRunnerConfiguration = async (req, res, next) => {
  try {
    const { id, leiaId } = req.params;
    const value = await updateReplicationLeiaRunnerConfigurationValidator.validateAsync(req.body, {
      abortEarly: false,
    });
    let provider, providerDriver;
    try {
      ({ provider, providerDriver } = await ReplicationService.getProviderAndProviderModuleForReplication(value.modelName));
    } catch (err) {
      // El modelo no está mapeado a ningún proveedor: señalamos el campo modelo de la Leia
      // para que el cliente pueda marcarlo en rojo, además del mensaje de error.
      err.statusCode = err.statusCode || 400;
      err.invalidLeias = [{ leiaId, missingFields: ['modelName'] }];
      throw err;
    }
    // If an apiKeyId is provided, record the owner (current user) so the runner can later resolve the secret securely

    if (value && value.apiKeyId && req.user && req.user.id) {
      value.apiKeyRequesterId = req.user.id;
      value.provider = providerDriver;
      const isValidProvider = await ReplicationService.validateApiKeyProviderForReplication(provider, value.apiKeyId, value.apiKeyRequesterId);
      if (!isValidProvider) {
        const error = new Error(`The provided API key ID is not valid for the selected model's provider.`);
        error.status = 400;
        throw error;
      }
    }
    const updatedReplication = await ReplicationService.updateLeiaRunnerConfiguration(id, leiaId, value);
    res.json(updatedReplication);
  } catch (err) {
    next(err);
  }
};

export const updateReplicationForm = async (req, res, next) => {
  try {
    const { id } = req.params;
    const value = await updateReplicationFormValidator.validateAsync(req.body, { abortEarly: false });
    const updatedReplication = await ReplicationService.updateForm(id, value.form);
    res.json(updatedReplication);
  } catch (err) {
    next(err);
  }
};

export const deleteReplicationForm = async (req, res, next) => {
  try {
    const { id } = req.params;
    const updatedReplication = await ReplicationService.deleteForm(id);
    res.json(updatedReplication);
  } catch (err) {
    next(err);
  }
};

export const toggleAskSolution = async (req, res, next) => {
  try {
    const { id, leiaId } = req.params;
    const updatedReplication = await ReplicationService.toggleAskSolution(id, leiaId);
    res.json(updatedReplication);
  } catch (err) {
    next(err);
  }
};

export const toggleEvaluateSolution = async (req, res, next) => {
  try {
    const { id, leiaId } = req.params;
    const updatedReplication = await ReplicationService.toggleEvaluateSolution(id, leiaId);
    res.json(updatedReplication);
  } catch (err) {
    next(err);
  }
};

export const updateEvaluationMode = async (req, res, next) => {
  try {
    const { id, leiaId } = req.params;
    const { evaluationMode } = req.body || {};
    const updatedReplication = await ReplicationService.updateEvaluationMode(id, leiaId, evaluationMode);
    res.json(updatedReplication);
  } catch (err) {
    next(err);
  }
};

export const toggleShowSolution = async (req, res, next) => {
  try {
    const { id, leiaId } = req.params;
    const updatedReplication = await ReplicationService.toggleShowSolution(id, leiaId);
    res.json(updatedReplication);
  } catch (err) {
    next(err);
  }
};

export const updateStagePreviousConversation = async (req, res, next) => {
  try {
    const { id, stageId } = req.params;
    const value = await updateStagePreviousConversationValidator.validateAsync(req.body, {
      abortEarly: false,
    });
    const updatedReplication = await ReplicationService.updateStagePreviousConversation(
      id,
      stageId,
      value
    );
    res.json(updatedReplication);
  } catch (err) {
    next(err);
  }
};

export const updateLeiaPreviousStageView = async (req, res, next) => {
  try {
    const { id, leiaId } = req.params;
    const value = await updateLeiaPreviousStageViewValidator.validateAsync(req.body, {
      abortEarly: false,
    });
    const updatedReplication = await ReplicationService.updateLeiaPreviousStageView(
      id,
      leiaId,
      value
    );
    res.json(updatedReplication);
  } catch (err) {
    next(err);
  }
};

export const getReplicationConversations = async (req, res, next) => {
  try {
    const conversations = await ReplicationService.getConversations(req.params.id);
    if (!isInteractionEventsEnabled()) {
      res.json(conversations);
      return;
    }
    // Each session carries how many events of each type it has; the events
    // themselves are loaded when a session is opened (getSessionEvents).
    const withCounts = await EventService.attachCounts(req.params.id, conversations);
    // Test runs still travel inline, without code, for clients that predate
    // the events API.
    res.json(await TestRunService.attachSummaries(req.params.id, withCounts));
  } catch (err) {
    next(err);
  }
};

// Timeline of interaction events of one session, without heavy content.
export const getSessionEvents = async (req, res, next) => {
  try {
    const { id, sessionId } = req.params;
    const events = await EventService.findForSession(id, sessionId);
    res.json({ events, total: events.length });
  } catch (err) {
    next(err);
  }
};

// One event with its content: the code of a test run (no other event has any).
export const getSessionEvent = async (req, res, next) => {
  try {
    const { id, sessionId, eventId } = req.params;
    res.json({ event: await EventService.findOne(id, sessionId, eventId) });
  } catch (err) {
    next(err);
  }
};

// The events export identifies students by email, so it is not part of what a
// share link delegates: only the owner of the replication or an admin.
export const downloadReplicationEventsCSV = async (req, res, next) => {
  try {
    if (!req.canManageReplication) {
      return res.status(403).json({ error: 'Only the replication owner or an administrator can download the events' });
    }
    const replication = req.replication;
    const csv = await EventService.getReplicationCSV(req.params.id);
    const filename = `${replication.name.replace(/\s+/g, '_')}_events.csv`;

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    next(err);
  }
};

// Full test runs of one session, including the code at each run.
export const getSessionTestRuns = async (req, res, next) => {
  try {
    const { id, sessionId } = req.params;
    const testRuns = await TestRunService.findForSession(id, sessionId);
    res.json({ testRuns });
  } catch (err) {
    next(err);
  }
};

export const downloadReplicationTestRunsCSV = async (req, res, next) => {
  try {
    const replication = req.replication;
    const csv = await TestRunService.getReplicationCSV(req.params.id);
    const filename = `${replication.name.replace(/\s+/g, '_')}_test_runs.csv`;

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    next(err);
  }
};

export const downloadReplicationConversationsCSV = async (req, res, next) => {
  try {
    const replication =  req.replication;
    const csv = await ReplicationService.getConversationsCSV(req.params.id);
    const filename = `${replication.name.replace(/\s+/g, '_')}_conversations.csv`;

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    next(err);
  }
};

export const updateSessionScore = async (req, res, next) => {
  try {
    const { id, sessionId } = req.params;
    const value = await updateSessionScoreValidator.validateAsync(req.body, { abortEarly: false });
    const updatedSession = await SessionService.saveScore(sessionId, value.score, id);
    res.json(updatedSession);
  } catch (err) {
    next(err);
  }
};

export const replicationNameExists = async (req, res, next) => {
  try {
    const { name } = req.params;
    const exists = await ReplicationService.checkNameExists(name);
    res.json({ exists });
  } catch (err) {
    next(err);
  }
};

export const updateReplicationLanguage = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { language } = req.body;
    const updatedReplication = await ReplicationService.updateLanguage(id, language);
    res.json(updatedReplication);
  } catch (err) {
    next(err);
  }
};
