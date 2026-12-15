import {
  generateOpaqueToken,
  hashOpaqueToken,
} from '../../../infrastructure/security/opaque-token.js';

/** Refresh tokens: tokens opacos de 256 bits; en `sessions` solo se guarda su SHA-256. */
export const generateRefreshToken = generateOpaqueToken;
export const hashRefreshToken = hashOpaqueToken;
