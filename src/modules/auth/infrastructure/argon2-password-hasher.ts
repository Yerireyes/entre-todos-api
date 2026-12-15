import { argon2, randomBytes, timingSafeEqual, type Argon2Parameters } from 'node:crypto';
import { promisify } from 'node:util';
import { PasswordHasher } from '../application/ports.js';

const argon2Async = promisify(argon2);

/** Parámetros mínimos recomendados por OWASP para argon2id: 19 MiB, 2 pasadas, 1 hilo. */
const PARAMS = { memory: 19_456, passes: 2, parallelism: 1, tagLength: 32 } as const;
const SALT_BYTES = 16;

/**
 * Hash de contraseñas con argon2id, usando el `crypto.argon2` de Node 24 (sin dependencias
 * nativas). Se guarda en formato PHC, que incluye los parámetros: si un día se endurecen, los
 * hashes viejos siguen verificándose con los suyos.
 *
 *   $argon2id$v=19$m=19456,t=2,p=1$<sal base64>$<hash base64>
 */
export class Argon2PasswordHasher extends PasswordHasher {
  async hash(password: string): Promise<string> {
    const nonce = randomBytes(SALT_BYTES);
    const tag = await derive(password, nonce, PARAMS);
    return [
      '',
      'argon2id',
      'v=19',
      `m=${PARAMS.memory},t=${PARAMS.passes},p=${PARAMS.parallelism}`,
      b64(nonce),
      b64(tag),
    ].join('$');
  }

  async verify(hash: string, password: string): Promise<boolean> {
    const parsed = parsePhc(hash);
    if (!parsed) return false;
    const tag = await derive(password, parsed.nonce, {
      ...parsed.params,
      tagLength: parsed.tag.length,
    });
    return timingSafeEqual(tag, parsed.tag);
  }
}

type Params = Pick<Argon2Parameters, 'memory' | 'passes' | 'parallelism' | 'tagLength'>;

function derive(password: string, nonce: Buffer, params: Params): Promise<Buffer> {
  return argon2Async('argon2id', { message: password, nonce, ...params });
}

const b64 = (buffer: Buffer) => buffer.toString('base64').replace(/=+$/, '');

function parsePhc(phc: string) {
  const match =
    /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/.exec(phc);
  if (!match) return null;
  const [, memory, passes, parallelism, nonce, tag] = match;
  return {
    params: { memory: Number(memory), passes: Number(passes), parallelism: Number(parallelism) },
    nonce: Buffer.from(nonce!, 'base64'),
    tag: Buffer.from(tag!, 'base64'),
  };
}
