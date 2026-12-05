import logger from '../../utils/logger.js';

// Accumulates the interaction events the students' browsers report, so that
// the ingest endpoint can answer at once and the database gets a few bulk
// writes instead of one write per event and request.
//
// What is buffered lives in the memory of this process until the next flush:
// a crash loses at most one flush window of observational events (a graceful
// shutdown flushes first). Nothing here needs another process: duplicates are
// resolved by the unique index on session + clientEventId.

// Flush window: events wait at most this long before being written.
export const EVENTS_FLUSH_MS = 2000;
// Or less, when this many are waiting.
export const EVENTS_FLUSH_AT = 500;
// Upper bound of what may wait. The ingest endpoint is unauthenticated (the
// session id is the credential), so a flood is dropped instead of growing the
// memory of the process.
export const MAX_BUFFERED_EVENTS = 20000;
// A flush that fails (database unreachable) is tried once more.
const MAX_ATTEMPTS = 2;

/**
 * @param {object} options
 * @param {(sessionId: string, items: object[]) => Promise<unknown>} options.store
 *   Writes the events of one session. Items are `{ event, sentAt, receivedAt }`.
 *   A rejection with a `statusCode` (unknown session, consent pending) drops
 *   them; any other rejection keeps them for one more attempt.
 */
export function createEventBuffer({
  store,
  flushMs = EVENTS_FLUSH_MS,
  flushAt = EVENTS_FLUSH_AT,
  maxBuffered = MAX_BUFFERED_EVENTS,
  setTimer = (callback, ms) => setTimeout(callback, ms),
  clearTimer = (handle) => clearTimeout(handle),
  log = logger,
} = {}) {
  let pending = [];
  let timer = null;
  // Flushes run one after another, so two never race over one session.
  let chain = Promise.resolve();
  let closed = false;
  let droppedSinceWarning = 0;

  function schedule() {
    if (timer !== null || pending.length === 0) return;
    timer = setTimer(() => {
      timer = null;
      void flush();
    }, closed ? 0 : flushMs);
    // A waiting flush must not keep the process alive on its own.
    timer?.unref?.();
  }

  function cancelTimer() {
    if (timer === null) return;
    clearTimer(timer);
    timer = null;
  }

  async function writeSession(sessionId, items) {
    try {
      await store(sessionId, items);
    } catch (err) {
      if (err?.statusCode) {
        // The session does not exist or cannot take events: nothing to retry.
        log.info(`Dropped ${items.length} buffered event(s) of session ${sessionId}: ${err.message}`);
        return;
      }
      const again = items.filter((item) => item.attempts + 1 < MAX_ATTEMPTS);
      const lost = items.length - again.length;
      if (lost > 0) log.warn(`Lost ${lost} buffered event(s) of session ${sessionId}: ${err?.message}`);
      for (const item of again) pending.push({ ...item, attempts: item.attempts + 1 });
    }
  }

  async function run() {
    cancelTimer();
    const batch = pending;
    pending = [];
    if (batch.length === 0) return;

    const bySession = new Map();
    for (const { sessionId, ...item } of batch) {
      if (!bySession.has(sessionId)) bySession.set(sessionId, []);
      bySession.get(sessionId).push(item);
    }
    for (const [sessionId, items] of bySession) {
      await writeSession(sessionId, items);
    }
    if (droppedSinceWarning > 0) {
      log.warn(`Event buffer full: dropped ${droppedSinceWarning} event(s)`);
      droppedSinceWarning = 0;
    }
    schedule();
  }

  /** Writes everything that is waiting. Resolves once it is written; never
   *  rejects. */
  function flush() {
    chain = chain.then(run).catch((err) => {
      log.error(`Event buffer flush failed: ${err?.message}`);
    });
    return chain;
  }

  /**
   * Takes validated events of one session for a later bulk write.
   * @returns {{ accepted: number, dropped: number }}
   */
  function enqueue(sessionId, events, { sentAt, receivedAt = new Date() } = {}) {
    let accepted = 0;
    for (const event of events) {
      if (pending.length >= maxBuffered) break;
      pending.push({ sessionId: String(sessionId), event, sentAt, receivedAt, attempts: 0 });
      accepted += 1;
    }
    const dropped = events.length - accepted;
    droppedSinceWarning += dropped;
    if (pending.length >= flushAt) void flush();
    else schedule();
    return { accepted, dropped };
  }

  /** Flushes what is waiting; later events are written without waiting. */
  function close() {
    closed = true;
    return flush();
  }

  return {
    enqueue,
    flush,
    close,
    get size() {
      return pending.length;
    },
  };
}
