const PRE_WORKBENCH_ORIGIN = 'https://pre.workbench.leia.ovh';
const PRODUCTION_WORKBENCH_ORIGIN = 'https://workbench.leia.ovh';

const ON = ['true', '1', 'on', 'yes'];
const OFF = ['false', '0', 'off', 'no'];

// Student interaction events (test runs, clipboard, page presence).
// INTERACTION_EVENTS_ENABLED switches them on or off for a deployment. Left
// empty, they are on only where the frontend is the pre workbench, as before
// the switch existed. Evaluated on every call, never cached.
export function isInteractionEventsEnabled(env = process.env) {
  const flag = String(env.INTERACTION_EVENTS_ENABLED ?? '').trim().toLowerCase();
  if (ON.includes(flag)) return true;
  if (OFF.includes(flag)) return false;
  const origins = (env.FRONTEND_URL || '').split(',').map((origin) => origin.trim().replace(/\/$/, ''));
  return origins.includes(PRE_WORKBENCH_ORIGIN) && !origins.includes(PRODUCTION_WORKBENCH_ORIGIN);
}

export function requireInteractionEvents(_req, res, next) {
  if (!isInteractionEventsEnabled()) {
    return res.status(404).json({ error: 'Interaction events are unavailable' });
  }
  return next();
}
