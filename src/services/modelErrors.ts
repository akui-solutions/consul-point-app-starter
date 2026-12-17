// The codes that change what the app does. Branch on these, never on message.
export const MODEL_ERROR = {
  CONFLICT: 'MINI_APP_RECORD_CONFLICT', // 409: someone saved first; re-read and retry
  ACCESS_DENIED: 'MINI_APP_RECORD_ACCESS_DENIED', // 403: a value of the access field is not granted
  SCHEMA_UNUSABLE: 'MODEL_SCHEMA_UNUSABLE', // 409: the model is misconfigured; never retry
  QUERY_INVALID: 'MINI_APP_FIELD_QUERY_INVALID', // 400: the query is wrong; fix it, never retry
} as const;

export class ModelApiError extends Error {
  readonly status: number;
  readonly code: string | null;
  // 422 on a strict model: the fields that did not match the schema.
  readonly errors: { field?: string; message?: string; [key: string]: unknown }[];

  constructor(status: number, message: string, code: string | null, errors: ModelApiError['errors']) {
    super(message);
    this.name = 'ModelApiError';
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
}
