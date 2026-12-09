const PRE_WORKBENCH_ORIGIN = 'https://pre.workbench.leia.ovh';
const PRODUCTION_WORKBENCH_ORIGIN = 'https://workbench.leia.ovh';

const ON = ['true', '1', 'on', 'yes'];
const OFF = ['false', '0', 'off', 'no'];

// Test runs of the code editor: the student "Run tests" button, the record of
// each run and the note the LEIA gets about them. TEST_RUNS_ENABLED switches
// them on or off for a deployment. Left empty, they are on only where the
// frontend is the pre workbench, as before the switch existed.
export function isTestRunsPreviewEnabled(env = process.env) {
  const flag = String(env.TEST_RUNS_ENABLED ?? '').trim().toLowerCase();
  if (ON.includes(flag)) return true;
  if (OFF.includes(flag)) return false;
  const origins = (env.FRONTEND_URL || '').split(',').map((origin) => origin.trim().replace(/\/$/, ''));
  return origins.includes(PRE_WORKBENCH_ORIGIN) && !origins.includes(PRODUCTION_WORKBENCH_ORIGIN);
}

export function requireTestRunsPreview(_req, res, next) {
  if (!isTestRunsPreviewEnabled()) {
    return res.status(404).json({ error: 'Test runs are unavailable' });
  }
  return next();
}
