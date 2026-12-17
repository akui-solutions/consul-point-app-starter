import { describe, expect, it } from 'vitest';
import { MODEL_ERROR, ModelApiError } from '@/services/modelApi';
import { classifySaveError, invalidFields } from '../saveErrors';

const error = (status: number, code: string | null = null, errors: ModelApiError['errors'] = []) =>
  new ModelApiError(status, `HTTP ${status}`, code, errors);

describe('classifySaveError', () => {
  it('tells the two 409s apart by code, not by status', () => {
    expect(classifySaveError(error(409, MODEL_ERROR.CONFLICT))).toBe('conflict');
    expect(classifySaveError(error(409, MODEL_ERROR.SCHEMA_UNUSABLE))).toBe('configError');
    // A 409 without a code is neither: it is not retried as a conflict.
    expect(classifySaveError(error(409))).toBe('unknown');
  });

  it('gives each other failure its own reason', () => {
    expect(classifySaveError(error(403, MODEL_ERROR.ACCESS_DENIED))).toBe('accessDenied');
    expect(classifySaveError(error(404))).toBe('notFound');
    expect(classifySaveError(error(422))).toBe('invalid');
    expect(classifySaveError(error(400, MODEL_ERROR.QUERY_INVALID))).toBe('unknown');
    expect(classifySaveError(new Error('Failed to fetch'))).toBe('unknown');
  });
});

describe('invalidFields', () => {
  it('turns the JSON pointers of a 422 into record keys', () => {
    const rejected = error(422, null, [
      { field: '/date', message: 'must match pattern' },
      { field: '/date', message: 'must be string' },
      { field: '/durationMinutes', message: 'must be <= 480' },
      // A missing required field names no field.
      { field: '', message: "must have required property 'time'" },
    ]);
    expect(invalidFields(rejected)).toEqual(['date', 'durationMinutes']);
  });

  it('names nothing for other failures', () => {
    expect(invalidFields(error(409, MODEL_ERROR.CONFLICT))).toEqual([]);
  });
});
