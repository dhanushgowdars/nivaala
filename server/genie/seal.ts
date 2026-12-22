import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/** AES-256-GCM for confirmation references at rest. The context binds a value to its owner and stage. */
export function sealer(secret?: string) {
  const configured = secret ? Buffer.from(secret, 'base64') : undefined;
  if (configured && configured.length !== 32) throw new Error('GENIE_STATE_KEY must be 32 bytes in base64');
  // Without a configured key, approvals pending during a restart cannot be opened and need a new preview.
  const key = configured ?? randomBytes(32);
  return {
    persistent: !!configured,
    seal(value: string, context: string) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(context));
      return Buffer.concat([iv, cipher.update(value, 'utf8'), cipher.final(), cipher.getAuthTag()]).toString('base64');
    },
    open(sealed: string, context: string) {
      try {
        const data = Buffer.from(sealed, 'base64');
        const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12), { authTagLength: 16 })
          .setAAD(Buffer.from(context)).setAuthTag(data.subarray(-16));
        return Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]).toString('utf8');
      } catch {
        return undefined;
      }
    }
  };
}
export type Sealer = ReturnType<typeof sealer>;
