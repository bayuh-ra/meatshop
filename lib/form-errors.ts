import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError, errorMessage } from './api-client';

/**
 * Puts an API error onto the form: field errors go under their fields, anything else
 * comes back as one message for the form. Returns '' when every error found a field.
 */
export function applyApiError<T extends FieldValues>(err: unknown, setError: UseFormSetError<T>, fields: readonly Path<T>[]): string {
  if (err instanceof ApiError && err.fields) {
    let mapped = false;
    for (const f of fields) {
      const msg = err.fields[f]?.[0];
      if (msg) {
        setError(f, { message: msg });
        mapped = true;
      }
    }
    if (mapped) return '';
  }
  return errorMessage(err);
}
