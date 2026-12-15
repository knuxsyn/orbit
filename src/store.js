// Where Orbit's data lives: one record in this browser's IndexedDB, on this
// device, and nowhere else. Optionally sealed with a passphrase.
//
//   record = { kind: 'plain', state } | { kind: 'sealed', envelope }
//
// Nothing in this file (or anywhere in Orbit) talks to a network.

import { emptyState, migrate } from './model.js';
import { seal, unseal, deriveKey, sealWithKey, unsealWithKey, newSalt, isEnvelope, canSeal, ITERATIONS } from './crypto.js';

const DB_NAME = 'orbit';
const STORE = 'kv';
const KEY = 'vault';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req?.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

export class Vault {
  state = null;
  locked = false; // sealed on disk and not yet opened this session
  sealed = false; // a passphrase is set
  memoryOnly = false; // storage is unavailable; nothing will persist
  demo = false; // showing sample data; saving is switched off
  #key = null;
  #salt = null;
  #envelope = null;
  #real = null;

  get canSeal() { return canSeal(); }

  async open(now = Date.now()) {
    let record;
    try {
      record = await tx('readonly', s => s.get(KEY));
    } catch {
      this.memoryOnly = true;
    }
    if (record?.kind === 'sealed') {
      this.sealed = true;
      this.locked = true;
      this.#envelope = record.envelope;
      return 'locked';
    }
    this.state = record?.kind === 'plain' ? migrate(record.state) : emptyState(now);
    return 'ready';
  }

  async unlock(passphrase) {
    const env = this.#envelope;
    const key = await deriveKey(passphrase, env.salt, env.iter);
    this.state = migrate(await unsealWithKey(env, key));
    this.#key = key;
    this.#salt = env.salt;
    this.locked = false;
  }

  lock() {
    if (!this.sealed) return;
    this.state = null;
    this.#key = null;
    this.locked = true;
  }

  async save() {
    if (this.demo || this.memoryOnly || this.locked || !this.state) return;
    let record;
    if (this.sealed) {
      this.#envelope = await sealWithKey(this.state, this.#key, { salt: this.#salt, iterations: ITERATIONS });
      record = { kind: 'sealed', envelope: this.#envelope };
    } else {
      record = { kind: 'plain', state: this.state };
    }
    await tx('readwrite', s => s.put(record, KEY));
  }

  async setPassphrase(passphrase) {
    this.#salt = newSalt();
    this.#key = await deriveKey(passphrase, this.#salt, ITERATIONS);
    this.sealed = true;
    await this.save();
  }

  async removePassphrase() {
    this.sealed = false;
    this.#key = null;
    this.#salt = null;
    this.#envelope = null;
    await this.save();
  }

  // A backup is always sealed, with a passphrase chosen at the moment of saving.
  async exportSealed(passphrase) {
    return JSON.stringify(await seal(this.state, passphrase));
  }

  exportReadable() {
    return JSON.stringify(this.state, null, 2);
  }

  // Replace everything with the contents of a backup (sealed) or readable copy.
  async importText(text, passphrase) {
    let parsed;
    try { parsed = JSON.parse(text); } catch { throw new Error('That file is not an Orbit backup.'); }
    const next = isEnvelope(parsed) ? await unseal(parsed, passphrase) : parsed;
    this.state = migrate(next);
    await this.save();
  }

  async erase(now = Date.now()) {
    this.state = emptyState(now);
    this.sealed = false;
    this.locked = false;
    this.#key = null;
    this.#salt = null;
    this.#envelope = null;
    if (!this.memoryOnly) await tx('readwrite', s => s.delete(KEY));
  }

  enterDemo(sample) {
    this.#real = this.state;
    this.state = sample;
    this.demo = true;
  }

  leaveDemo() {
    this.state = this.#real;
    this.#real = null;
    this.demo = false;
  }
}

// Ask the browser not to evict this origin's storage under pressure.
export async function askToPersist() {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}
