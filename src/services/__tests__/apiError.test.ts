import { describe, expect, it } from 'vitest';
import { ApiError, toApiError } from '../api';
import { isConflict, isModelSchemaUnusable } from '../modelApi';

const response = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

describe('toApiError', () => {
  it('keeps the code the platform sends', async () => {
    const error = await toApiError(response(409, { statusCode: 409, code: 'MODEL_SCHEMA_UNUSABLE', errors: [] }));
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(409);
    expect(error.code).toBe('MODEL_SCHEMA_UNUSABLE');
  });

  it('tolerates a body without a code or without JSON', async () => {
    expect((await toApiError(response(409, { message: 'Conflict' }))).code).toBeUndefined();
    expect((await toApiError(new Response('oops', { status: 500 }))).status).toBe(500);
  });
});

describe('409 errors', () => {
  it('tells a broken app model apart from a stale copy', () => {
    const broken = new ApiError(409, 'MODEL_SCHEMA_UNUSABLE');
    expect(isModelSchemaUnusable(broken)).toBe(true);
    expect(isConflict(broken)).toBe(false);

    const stale = new ApiError(409);
    expect(isConflict(stale)).toBe(true);
    expect(isModelSchemaUnusable(stale)).toBe(false);
  });
});
