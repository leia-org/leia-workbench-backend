import express from 'express';

// Interaction events arrive in batches and a test run carries the code under
// test, so their route accepts a larger JSON body than the rest of the API. It
// has to be mounted before the global express.json(), which would otherwise
// reject the body first.
//
// The student client sends them with navigator.sendBeacon as `text/plain`: a
// CORS-safelisted type, so the browser sends the request without a preflight
// (a beacon cannot wait for one). The body is JSON all the same.
export const EVENTS_BODY_LIMIT = '512kb';
export const EVENTS_BODY_PATH = '/api/v1/interactions/:sessionId/events';
export const EVENTS_BODY_TYPES = ['application/json', 'text/plain'];

export const eventsBodyParser = express.json({ limit: EVENTS_BODY_LIMIT, type: EVENTS_BODY_TYPES });
