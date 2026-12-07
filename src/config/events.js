// How long observational interaction events (clipboard, page presence) are
// kept, counted from when they happened. Each one is stored with its
// `expiresAt` and MongoDB deletes it once that has passed (TTL index, see
// models/Event.js). Test runs are kept like messages and do not expire.
//
// A new value applies to the events stored from then on.
export const DEFAULT_EVENTS_RETENTION_DAYS = 365;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function eventsRetentionDays(env = process.env) {
  const days = Number.parseInt(env.EVENTS_RETENTION_DAYS ?? '', 10);
  return Number.isFinite(days) && days > 0 ? days : DEFAULT_EVENTS_RETENTION_DAYS;
}

/** When an observational event that happened at `at` is deleted. */
export function eventExpiry(at, env = process.env) {
  return new Date(new Date(at).getTime() + eventsRetentionDays(env) * MS_PER_DAY);
}
