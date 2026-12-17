import { MODEL_ERROR, ModelApiError } from '@/services/modelApi';

// Why a save did not go through, as far as the person using the app is
// concerned. Decided by `code` first: the status alone is ambiguous (there
// are two different 409s).
export type SaveFailure = 'conflict' | 'accessDenied' | 'notFound' | 'invalid' | 'configError' | 'unknown';

export function classifySaveError(error: unknown): SaveFailure {
  if (!(error instanceof ModelApiError)) return 'unknown';
  switch (error.code) {
    case MODEL_ERROR.CONFLICT:
      return 'conflict';
    case MODEL_ERROR.ACCESS_DENIED:
      return 'accessDenied';
    case MODEL_ERROR.SCHEMA_UNUSABLE:
      return 'configError';
    case MODEL_ERROR.QUERY_INVALID:
      return 'unknown';
  }
  if (error.status === 404) return 'notFound';
  if (error.status === 422) return 'invalid';
  return 'unknown';
}

// The fields a 422 names, as top-level record keys. The server sends a JSON
// pointer ("/date"); a missing required field or an unknown one comes with an
// empty pointer, which names no field.
export function invalidFields(error: unknown): string[] {
  if (!(error instanceof ModelApiError) || error.status !== 422) return [];
  const fields = error.errors
    .map((item) => (typeof item.field === 'string' ? item.field.split('/').filter(Boolean)[0] : undefined))
    .filter((field): field is string => Boolean(field));
  return [...new Set(fields)];
}
