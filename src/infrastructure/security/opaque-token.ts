import { createHash, randomBytes } from 'node:crypto';

/**
 * Tokens opacos de un solo propósito (refresh tokens, invitaciones): 256 bits aleatorios en
 * base64url. En la BD solo se guarda su SHA-256, así una filtración de la tabla no permite
 * usarlos. No hace falta un hash lento: el token ya tiene entropía completa, no es una contraseña.
 */
export function generateOpaqueToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashOpaqueToken(token) };
}

export function hashOpaqueToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
