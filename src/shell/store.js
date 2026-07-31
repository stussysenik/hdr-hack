/**
 * STORE — persistence, with an honest failure mode.
 *
 * The applet is designed to be opened from a USB stick with a double click.
 * That means a `file://` origin, and `file://` localStorage is a coin flip:
 * Chrome and Safari allow it, Firefox partitions it per-file, and a private
 * window may refuse it outright.
 *
 * So every write is attempted and the result is *recorded*. `store.durable`
 * is false when the deck is running from memory only, and the ledger surface
 * says so — a study app that silently forgets is worse than one that admits it
 * cannot remember.
 */

const STORE_KEY = 'hdr-hack/v1';

const store = {
  durable: false,
  reason: 'untested',
  _mem: null,

  probe() {
    try {
      const k = STORE_KEY + '/probe';
      localStorage.setItem(k, '1');
      const ok = localStorage.getItem(k) === '1';
      localStorage.removeItem(k);
      this.durable = ok;
      this.reason = ok ? 'localStorage' : 'read-back failed';
    } catch (e) {
      this.durable = false;
      this.reason = e && e.name === 'SecurityError' ? 'blocked by origin' : 'unavailable';
    }
    return this.durable;
  },

  read() {
    if (!this.durable) return this._mem;
    try {
      return localStorage.getItem(STORE_KEY);
    } catch {
      return this._mem;
    }
  },

  write(text) {
    this._mem = text;
    if (!this.durable) return false;
    try {
      localStorage.setItem(STORE_KEY, text);
      return true;
    } catch (e) {
      // Quota is the realistic failure once a deck accumulates history.
      this.durable = false;
      this.reason = 'quota exceeded';
      return false;
    }
  },

  clear() {
    this._mem = null;
    try {
      localStorage.removeItem(STORE_KEY);
    } catch {
      /* nothing to do — memory copy is already gone */
    }
  },

  /** Approximate bytes held, for the ledger's own footprint readout. */
  size() {
    const t = this.read();
    return t ? new Blob([t]).size : 0;
  },
};
