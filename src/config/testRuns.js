// Test runs of the code editor (the student "Run tests" button, the record of
// each run and the note the LEIA gets about them) are on in every deployment.
// They used to be offered only where the frontend was the pre workbench; the
// switch stays as a function so its callers need no change.
export function isTestRunsPreviewEnabled() {
  return true;
}

export function requireTestRunsPreview(_req, _res, next) {
  return next();
}
