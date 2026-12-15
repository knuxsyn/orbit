// Sealing: turn Orbit's data into an envelope that is unreadable without the
// passphrase. Used for the optional lock and for every backup file.
//
//   passphrase --PBKDF2-SHA256, 600k rounds, random salt--> 256-bit key
//   data       --AES-256-GCM, fresh random 96-bit nonce----> ciphertext
//
// Only the browser's own Web Crypto is used. There is no recovery: a lost
// passphrase means the sealed data is gone, by design.

export const ITERATIONS = 600000;

const subtle = () => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error('Sealing needs a secure page (https). It is unavailable here.');
  return s;
};

export const canSeal = () => Boolean(globalThis.crypto?.subtle);

function toB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromB64(text) {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function isEnvelope(obj) {
  return Boolean(obj && obj.orbit === 1 && typeof obj.salt === 'string' && typeof obj.iv === 'string' && typeof obj.ct === 'string');
}

export async function deriveKey(passphrase, saltB64, iterations = ITERATIONS) {
  const material = await subtle().importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(saltB64), iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false, // not extractable: script can use the key but never read it out
    ['encrypt', 'decrypt'],
  );
}

export function newSalt() {
  return toB64(crypto.getRandomValues(new Uint8Array(16)));
}

export async function sealWithKey(data, key, { salt, iterations = ITERATIONS }) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(data));
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, plain));
  return { orbit: 1, kdf: 'PBKDF2-SHA256', cipher: 'AES-256-GCM', iter: iterations, salt, iv: toB64(iv), ct: toB64(ct) };
}

export async function unsealWithKey(envelope, key) {
  try {
    const plain = await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(envelope.iv) }, key, fromB64(envelope.ct));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new Error('Wrong passphrase, or the file is damaged.');
  }
}

export async function seal(data, passphrase, { iterations = ITERATIONS } = {}) {
  const salt = newSalt();
  const key = await deriveKey(passphrase, salt, iterations);
  return sealWithKey(data, key, { salt, iterations });
}

export async function unseal(envelope, passphrase) {
  if (!isEnvelope(envelope)) throw new Error('This is not a sealed Orbit file.');
  const key = await deriveKey(passphrase, envelope.salt, envelope.iter);
  return unsealWithKey(envelope, key);
}
