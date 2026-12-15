import { applyDecorators } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import { apiErrorSchema } from '../../contracts/index.js';

/**
 * Documenta respuestas de error con la forma estándar `ApiError`, para que los clientes
 * generados también tengan tipado el cuerpo de los errores.
 *
 *   @ApiErrorResponse(409, 'Ya existe una cuenta con ese correo')
 */
export function ApiErrorResponse(status: number, description: string) {
  return applyDecorators(ApiResponse({ status, description, standardSchema: apiErrorSchema }));
}

/** Error 400 de validación: `issues` dice qué campo falló y por qué. */
export const ApiValidationErrorResponse = () =>
  ApiErrorResponse(400, 'Datos inválidos: `issues` indica cada campo con problemas');
