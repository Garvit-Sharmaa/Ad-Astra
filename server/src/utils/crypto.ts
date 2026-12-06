import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

const PREFIX = 'enc:v1:';

const getKey = (): Buffer => {
  const secret =
    process.env.DATA_ENCRYPTION_KEY ||
    process.env.JWT_SECRET ||
    'ad-astra-dev-fallback-encryption-key-32b';
  return createHash('sha256').update(secret).digest();
};

/**
 * Encrypts sensitive clinical text at rest using AES-256-GCM.
 * Returns a prefixed string; safe to store in MongoDB string fields.
 */
export function encryptClinicalText(plainText?: string | null): string | undefined {
  if (!plainText) return undefined;
  if (plainText.startsWith(PREFIX)) return plainText;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * Decrypts clinical text. Backward-compatible with legacy plaintext strings.
 */
export function decryptClinicalText(cipherText?: string | null): string | undefined {
  if (!cipherText) return undefined;
  if (!cipherText.startsWith(PREFIX)) return cipherText;
  try {
    const payload = cipherText.slice(PREFIX.length);
    const [ivB64, tagB64, dataB64] = payload.split(':');
    if (!ivB64 || !tagB64 || !dataB64) return cipherText;
    const decipher = createDecipheriv('aes-256-gcm', getKey(), Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '[Encrypted clinical content unavailable]';
  }
}
