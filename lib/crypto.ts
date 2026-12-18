import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

function key(): Buffer {
  const hex = process.env.APP_SECRET;
  if (!hex || hex.length < 64) throw new Error('APP_SECRET must be 64 hex characters');
  return Buffer.from(hex.slice(0, 64), 'hex');
}

/** AES-256-GCM encrypt. Output: base64(iv|tag|ciphertext) prefixed with "enc:". */
export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return 'enc:' + Buffer.concat([iv, c.getAuthTag(), data]).toString('base64');
}

export function decrypt(value: string): string {
  if (!value.startsWith('enc:')) return value;
  const raw = Buffer.from(value.slice(4), 'base64');
  const d = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
}

export function sign(payload: string): string {
  return createHmac('sha256', key()).update(payload).digest('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function token(bytes = 24): string {
  return randomBytes(bytes).toString('base64url');
}
