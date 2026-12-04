/**
 * Diagnostics log (headless-safe, no DOM): rate-limited error reporting plus ring buffers of recent distinct
 * errors and graphics events. App owns one (`app.diag`); Settings > Graphics info prints it.
 *
 *   diag.error(where, err, { silent })  -> { entry, first, persistent }
 *       logs the first occurrence of each distinct error (where + message), then at most one line per
 *       `logEvery` ms with a repeat count; `persistent` is true exactly once, when the same error repeats
 *       `burst` times within `burstWindow` ms (a per-frame failure, even at a few fps) — the caller surfaces it once (toast).
 *   diag.event(kind, detail)            -> records a graphics / app event (context loss, self-check, ...)
 *   diag.errors  diag.events  diag.counts
 */
export class Diagnostics {
  constructor({ maxErrors = 12, maxEvents = 24, logEvery = 10000, burst = 20, burstWindow = 10000, log = console } = {}) {
    this.maxErrors = maxErrors;
    this.maxEvents = maxEvents;
    this.logEvery = logEvery;
    this.burst = burst;
    this.burstWindow = burstWindow;
    this.log = log;
    this.errors = []; // most recent last
    this.events = [];
    this.counts = {};
    this._byKey = new Map();
  }

  _now() {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  error(where, err, { silent = false } = {}) {
    const message = String(err?.message ?? err ?? 'unknown error').slice(0, 300);
    const key = where + '|' + message;
    const t = this._now();
    let e = this._byKey.get(key);
    if (!e) {
      e = { where, message, stack: typeof err?.stack === 'string' ? err.stack.split('\n').slice(1, 4).map((s) => s.trim()).join(' | ') : '', count: 0, first: t, last: t, loggedAt: -Infinity, suppressed: 0, burstStart: t, burstCount: 0, surfaced: false };
      this._byKey.set(key, e);
      this.errors.push(e);
      if (this.errors.length > this.maxErrors) this._byKey.delete(this._key(this.errors.shift()));
    } else {
      // most recent last
      const i = this.errors.indexOf(e);
      if (i >= 0 && i !== this.errors.length - 1) this.errors.push(...this.errors.splice(i, 1));
    }
    e.count++;
    e.last = t;
    if (!silent) {
      if (t - e.loggedAt >= this.logEvery) {
        const extra = e.suppressed ? ` (repeated ${e.suppressed}x since the last report)` : '';
        this.log.error?.(`[${where}]${extra}`, err);
        e.loggedAt = t;
        e.suppressed = 0;
      } else e.suppressed++;
    }
    if (t - e.burstStart > this.burstWindow) {
      e.burstStart = t;
      e.burstCount = 0;
    }
    e.burstCount++;
    let persistent = false;
    if (!e.surfaced && e.burstCount >= this.burst) {
      e.surfaced = true;
      persistent = true;
    }
    return { entry: e, first: e.count === 1, persistent };
  }

  _key(e) {
    return e.where + '|' + e.message;
  }

  event(kind, detail = {}) {
    this.counts[kind] = (this.counts[kind] || 0) + 1;
    this.events.push({ t: Math.round(this._now()), kind, detail });
    if (this.events.length > this.maxEvents) this.events.shift();
  }
}
