import { argon2Sync, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Argon2PasswordHasher } from './argon2-password-hasher.js';

const b64 = (b: Buffer) => b.toString('base64').replace(/=+$/, '');

describe('Argon2PasswordHasher', () => {
  const hasher = new Argon2PasswordHasher();

  it('genera un hash PHC de argon2id con sal aleatoria', async () => {
    const [a, b] = await Promise.all([hasher.hash('secreto-123'), hasher.hash('secreto-123')]);
    expect(a).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/);
    expect(a).not.toBe(b);
  });

  it('verifica la contraseña correcta y rechaza las demás', async () => {
    const hash = await hasher.hash('secreto-123');
    expect(await hasher.verify(hash, 'secreto-123')).toBe(true);
    expect(await hasher.verify(hash, 'secreto-124')).toBe(false);
    expect(await hasher.verify(hash, '')).toBe(false);
  });

  it('verifica hashes creados con otros parámetros (se leen del propio hash)', async () => {
    const nonce = randomBytes(16);
    const tag = argon2Sync('argon2id', {
      message: 'antigua',
      nonce,
      memory: 8192,
      passes: 3,
      parallelism: 1,
      tagLength: 32,
    });
    const legacy = `$argon2id$v=19$m=8192,t=3,p=1$${b64(nonce)}$${b64(tag)}`;

    expect(await hasher.verify(legacy, 'antigua')).toBe(true);
    expect(await hasher.verify(legacy, 'nueva')).toBe(false);
  });

  it('rechaza hashes con un formato desconocido', async () => {
    expect(await hasher.verify('$2b$10$bcrypt-no-soportado', 'x')).toBe(false);
    expect(await hasher.verify('', 'x')).toBe(false);
  });
});
