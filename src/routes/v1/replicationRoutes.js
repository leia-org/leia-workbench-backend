import express from 'express';
import { requireTestRunsPreview } from '../../config/testRuns.js';
import { requireInteractionEvents } from '../../config/features.js';
import {
  createReplication,
  getReplicationById,
  getAllReplicationsByQuery,
  updateReplicationName,
  regenerateReplicationCode,
  toggleReplicationIsActive,
  updateReplicationDuration,
  updateReplicationExperiment,
  updateReplicationLeiaRunnerConfiguration,
  toggleReplicationIsRepeatable,
  updateReplicationForm,
  updateDataUsage,
  deleteReplicationForm,
  toggleAskSolution,
  toggleEvaluateSolution,
  updateEvaluationMode,
  toggleShowSolution,
  updateStagePreviousConversation,
  updateLeiaPreviousStageView,
  getReplicationConversations,
  downloadReplicationConversationsCSV,
  getSessionTestRuns,
  downloadReplicationTestRunsCSV,
  getSessionEvents,
  getSessionEvent,
  downloadReplicationEventsCSV,
  updateSessionScore,
  regenerateReplicationShareToken,
  toggleReplicationIsShared,
  updateReplicationLanguage,
  replicationNameExists
} from '../../controllers/v1/replicationController.js';
import { authContext, requireAdvanced, requireReplicationManager } from '../../middlewares/auth.js';

const router = express.Router();

// POST
router.post('/', requireAdvanced, createReplication);

// PATCH
router.patch('/:id/name', requireAdvanced, authContext, requireReplicationManager, updateReplicationName);
router.patch('/:id/regenerate-code', authContext, regenerateReplicationCode);
router.patch('/:id/regenerate-share-token', requireAdvanced, regenerateReplicationShareToken);
router.patch('/:id/toggle-active', authContext, toggleReplicationIsActive);
router.patch('/:id/toggle-repeatable', authContext, toggleReplicationIsRepeatable);
router.patch('/:id/toggle-shared', requireAdvanced, toggleReplicationIsShared);
router.patch('/:id/language', authContext, requireReplicationManager, updateReplicationLanguage);
router.patch('/:id/leia/:leiaId/toggle-ask-solution', authContext, toggleAskSolution);
router.patch('/:id/leia/:leiaId/toggle-evaluate-solution', authContext, toggleEvaluateSolution);
router.patch('/:id/leia/:leiaId/evaluation-mode', authContext, updateEvaluationMode);
router.patch('/:id/leia/:leiaId/toggle-show-solution', authContext, toggleShowSolution);
router.patch('/:id/leia/:leiaId/previous-stage-view', authContext, updateLeiaPreviousStageView);
router.patch('/:id/stages/:stageId/previous-conversation', authContext, updateStagePreviousConversation);
router.patch('/:id/duration', authContext, updateReplicationDuration);
router.patch('/:id/experiment', authContext, requireReplicationManager, updateReplicationExperiment);
router.patch('/:id/form', authContext, updateReplicationForm);
router.patch('/:id/data-usage', authContext, updateDataUsage);
router.patch('/:id/leia/:leiaId/runner-configuration', authContext, updateReplicationLeiaRunnerConfiguration);
router.patch('/:id/sessions/:sessionId/score', authContext, requireReplicationManager, updateSessionScore);
// GET
router.get('/', requireAdvanced, getAllReplicationsByQuery);
router.get('/:id/conversations', authContext, getReplicationConversations);
router.get('/:id/conversations/csv', authContext, downloadReplicationConversationsCSV);
router.get('/:id/test-runs/csv', requireTestRunsPreview, authContext, downloadReplicationTestRunsCSV);
router.get('/:id/sessions/:sessionId/test-runs', requireTestRunsPreview, authContext, getSessionTestRuns);
router.get('/:id/events/csv', requireInteractionEvents, authContext, downloadReplicationEventsCSV);
router.get('/:id/sessions/:sessionId/events', requireInteractionEvents, authContext, getSessionEvents);
router.get('/:id/sessions/:sessionId/events/:eventId', requireInteractionEvents, authContext, getSessionEvent);
router.get('/:id', authContext, getReplicationById);
router.get('/exists/:name', requireAdvanced, replicationNameExists);
// DELETE
router.delete('/:id/form', authContext, deleteReplicationForm);

export default router;
