import { createHash, randomBytes } from 'node:crypto';

/**
 * Refresh tokens opacos: 256 bits aleatorios. En la BD solo se guarda su SHA-256, así una
 * filtración de la tabla `sessions` no permite suplantar a nadie. No hace falta un hash lento:
 * el token ya tiene entropía completa, no es una contraseña.
 */
export function generateRefreshToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashRefreshToken(token) };
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
