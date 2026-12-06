import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';

/**
 * Encrypts a small secret (a member's TOTP seed) for storage: AES-256-GCM,
 * with the IV and authentication tag packed in front of the ciphertext.
 *
 * The key is derived from `TOTP_SECRET_KEY` — or, when that is not set, from
 * `JWT_SECRET` under a different label. Rotating the signing secret then
 * signs everybody out *and* would orphan every enrolled authenticator, which
 * is why a deployment that rotates `JWT_SECRET` should pin `TOTP_SECRET_KEY`.
 */
export function deriveKey(secretMaterial: string): Buffer {
  return createHash('sha256').update(`puong:totp:${secretMaterial}`).digest();
}

export function seal(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}

/** Throws if the key is wrong or the stored value was altered. */
export function open(sealed: string, key: Buffer): string {
  const raw = Buffer.from(sealed, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([
    decipher.update(raw.subarray(28)),
    decipher.final(),
  ]).toString('utf8');
}
