import ConversationDynamicsService from '../../services/v1/ConversationDynamicsService.js';
import InteractionService from '../../services/v1/InteractionService.js';
import TestRunService from '../../services/v1/TestRunService.js';
import { createTestRunValidator } from '../../validators/v1/testRunValidator.js';
import EventService from '../../services/v1/EventService.js';
import { eventBatchValidator } from '../../validators/v1/eventValidator.js';
import {
  startSessionValidator,
  sendSessionMessageValidator,
  streamSessionMessageValidator,
  saveResultAndFinishSessionValidator,
  startTestSessionValidator,
  saveDraftValidator,
  dataUsageConsentValidator,
} from '../../validators/v1/interactionValidator.js';

export const getConversationDynamics = async (req, res, next) => {
  try { res.json(await ConversationDynamicsService.getState(req.params.sessionId)); }
  catch (error) { next(error); }
};

export const startSession = async (req, res, next) => {
  try {
    const value = await startSessionValidator.validateAsync(req.body);
    const sessionId = await InteractionService.startSession(value.email, value.code);
    res.status(201).json({ sessionId });
  } catch (error) {
    next(error);
  }
};

export const recordDataUsageConsent = async (req, res, next) => {
  try {
    const { accepted } = await dataUsageConsentValidator.validateAsync(req.body);
    res.json(await InteractionService.recordDataUsageConsent(req.params.sessionId, accepted));
  } catch (error) {
    next(error);
  }
};

export const startTestSession = async (req, res, next) => {
  try {
    const { replicationId } = await startTestSessionValidator.validateAsync(req.body);
    const sessionId = await InteractionService.startTestSession(replicationId);
    res.status(201).json({ sessionId });
  } catch (error) {
    next(error);
  }
};

export const continueStage = async (req, res, next) => {
  try {
    const sessionId = await InteractionService.continueStage(req.params.sessionId);
    res.json({ sessionId });
  } catch (error) {
    next(error);
  }
};

export const getSessionData = async (req, res, next) => {
  try {
    const { sessionId } = req.params;
    const data = await InteractionService.getSessionData(sessionId);
    res.json(data);
  } catch (error) {
    next(error);
  }
};

export const sendSessionMessage = async (req, res, next) => {
  try {
    const value = await sendSessionMessageValidator.validateAsync(req.body);
    const { sessionId } = req.params;
    const result = await InteractionService.sendSessionMessage(sessionId, value.message, {
      tools: value.tools,
      toolResults: value.toolResults,
    });
    // Runner may return either a final text message or a batch of tool
    // calls that the frontend has to execute. We forward whichever shape
    // came back; the frontend distinguishes by the presence of toolCalls.
    const nudge = result && typeof result === 'object' && result.nudge ? result.nudge : undefined;
    if (result && Array.isArray(result.messages)) {
      res.json({
        messages: result.messages,
        state: result.state,
        partial: Boolean(result.partial),
        ...(nudge ? { nudge } : {}),
      });
    } else if (result && Array.isArray(result.toolCalls) && result.toolCalls.length > 0) {
      res.json({ toolCalls: result.toolCalls, ...(nudge ? { nudge } : {}) });
    } else {
      const message = typeof result === 'string' ? result : result?.message;
      const conversationDynamics = await ConversationDynamicsService.getState(sessionId);
      res.json({ message, conversationDynamics, ...(nudge ? { nudge } : {}) });
    }
  } catch (error) {
    next(error);
  }
};

const writeSse = (res, event, data) => {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
};

export const streamSessionMessage = async (req, res, next) => {
  try {
    const value = await streamSessionMessageValidator.validateAsync(req.body);
    const { sessionId } = req.params;

    res.status(200);
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();
    writeSse(res, 'ready', { connected: true });

    const heartbeat = setInterval(() => {
      if (!res.writableEnded && !res.destroyed) res.write(': keep-alive\n\n');
    }, 15000);

    try {
      const result = await InteractionService.streamSessionMessage(
        sessionId,
        value.message,
        {
          onRoute: async (route) => writeSse(res, 'route', route),
          onMessage: async (message) => writeSse(res, 'message', { message }),
        }
      );
      writeSse(res, 'complete', result);
    } catch (error) {
      const statusCode = error.statusCode || 500;
      writeSse(res, 'error', {
        error: statusCode >= 500 ? 'The MultiLEIA conversation stream failed' : error.message,
        statusCode,
      });
    } finally {
      clearInterval(heartbeat);
      if (!res.writableEnded && !res.destroyed) res.end();
    }
  } catch (error) {
    next(error);
  }
};

export const saveResultAndFinishSession = async (req, res, next) => {
  try {
    const value = await saveResultAndFinishSessionValidator.validateAsync(req.body);
    const { sessionId } = req.params;
    const session = await InteractionService.saveResultAndFinishSession(sessionId, value.result);
    res.json(session);
  } catch (error) {
    next(error);
  }
};

export const finishSession = async (req, res, next) => {
  try {
    const { sessionId } = req.params;
    const session = await InteractionService.finishSession(sessionId);
    res.json(session);
  } catch (error) {
    next(error);
  }
};

export const saveDraft = async (req, res, next) => {
  try {
    const value = await saveDraftValidator.validateAsync(req.body);
    const { sessionId } = req.params;
    const session = await InteractionService.saveDraft(sessionId, value.draft);
    res.json(session);
  } catch (error) {
    next(error);
  }
};

// Stores one execution of the code editor's test suite, reported by the
// widget whether the student or the LEIA started it.
export const createTestRun = async (req, res, next) => {
  try {
    const value = await createTestRunValidator.validateAsync(req.body, { stripUnknown: true });
    const { run, created } = await TestRunService.record(req.params.sessionId, value);
    // 200 for a repeated clientRunId: the run was already stored.
    res.status(created ? 201 : 200).json({ id: run.id, createdAt: run.createdAt });
  } catch (error) {
    next(error);
  }
};

export const getEvaluation = async (req, res, next) => {
  try {
    const { sessionId } = req.params;
    const evaluation = await InteractionService.getEvaluation(sessionId);
    res.json(evaluation);
  } catch (error) {
    next(error);
  }
};

export const getSolution = async (req, res, next) => {
  try {
    const { sessionId } = req.params;
    const solution = await InteractionService.getSolutionAndFormat(sessionId);
    res.json(solution);
  } catch (error) {
    next(error);
  }
};

export const getPreviousStageConversation = async (req, res, next) => {
  try {
    const { sessionId } = req.params;
    const view = typeof req.query.view === 'string' ? req.query.view : undefined;
    const data = await InteractionService.getPreviousStageConversation(sessionId, { view });
    res.json(data);
  } catch (error) {
    next(error);
  }
};

export const getPreviousStageSubmittedSolution = async (req, res, next) => {
  try {
    const { sessionId } = req.params;
    const view = typeof req.query.view === 'string' ? req.query.view : undefined;
    const data = await InteractionService.getPreviousStageSubmittedSolution(sessionId, { view });
    res.json(data);
  } catch (error) {
    next(error);
  }
};

// Takes a batch of student interaction events (test runs, clipboard, page
// presence), usually sent with navigator.sendBeacon, which never reads the
// answer. Answers 202 as soon as the batch is accepted: test runs are already
// stored by then, the rest is written in bulk shortly after (EventService.accept).
// An event that cannot be taken is listed, it does not fail the batch.
export const recordEvents = async (req, res, next) => {
  try {
    const batch = await eventBatchValidator.validateAsync(req.body, { stripUnknown: true });
    const result = await EventService.accept(req.params.sessionId, batch);
    res.status(202).json(result);
  } catch (error) {
    next(error);
  }
};
