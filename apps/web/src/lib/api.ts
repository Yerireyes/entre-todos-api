import type { ApiError, HealthResponse } from '@entre-todos/contracts';

const API_BASE = import.meta.env.VITE_API_URL ?? '/api/v1';

export class ApiRequestError extends Error {
  readonly status: number;
  readonly body: ApiError | undefined;

  constructor(status: number, body: ApiError | undefined) {
    super(body?.message ?? `Error ${status}`);
    this.name = 'ApiRequestError';
    this.status = status;
    this.body = body;
  }
}

/** fetch con la URL base de la API, JSON y errores tipados. */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...init,
    headers: { 'Content-Type': 'application/json', ...init.headers },
  });
  const body: unknown =
    response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) throw new ApiRequestError(response.status, body as ApiError | undefined);
  return body as T;
}

/** El endpoint de salud responde 503 con el mismo cuerpo cuando algo falla. */
export async function getHealth(): Promise<HealthResponse> {
  try {
    return await apiFetch<HealthResponse>('/health');
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 503 && error.body) {
      return error.body as unknown as HealthResponse;
    }
    throw error;
  }
}
