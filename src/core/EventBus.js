/**
 * Tiny synchronous pub/sub bus.
 *   const off = bus.on('enemyKilled', e => ...); off();
 *   bus.on('*', (type, payload) => ...)  // wildcard listener receives (type, payload)
 */
export class EventBus {
  constructor() {
    this.handlers = new Map();
  }

  on(type, fn) {
    let list = this.handlers.get(type);
    if (!list) this.handlers.set(type, (list = []));
    list.push(fn);
    return () => this.off(type, fn);
  }

  once(type, fn) {
    const off = this.on(type, (p) => {
      off();
      fn(p);
    });
    return off;
  }

  off(type, fn) {
    const list = this.handlers.get(type);
    if (!list) return;
    const i = list.indexOf(fn);
    if (i >= 0) list.splice(i, 1);
  }

  emit(type, payload) {
    const list = this.handlers.get(type);
    if (list && list.length) {
      // iterate over a snapshot so handlers may unsubscribe while dispatching
      const snap = list.length === 1 ? list : list.slice();
      for (let i = 0; i < snap.length; i++) {
        try {
          snap[i](payload);
        } catch (err) {
          console.error(`[EventBus] handler for "${type}" threw`, err);
        }
      }
    }
    const any = this.handlers.get('*');
    if (any && any.length) {
      for (const fn of any.slice()) {
        try {
          fn(type, payload);
        } catch (err) {
          console.error('[EventBus] wildcard handler threw', err);
        }
      }
    }
  }

  clear() {
    this.handlers.clear();
  }
}
