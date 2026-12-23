// Browser-side calls to our API routes (used by the TanStack Query hooks in hooks/).
// Every route answers errors as { error, message?, fields? } (see lib/http.ts withApi).

export class ApiError extends Error {
  status: number;
  code: string;
  fields?: Record<string, string[]>;

  constructor(status: number, code: string, message?: string, fields?: Record<string, string[]>) {
    super(message ?? code);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

/** fetch + JSON. Throws ApiError for non-2xx answers and for network failures (status 0). */
export async function apiFetch<T>(url: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init.method ?? "GET",
      headers: init.body === undefined ? undefined : { "content-type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError(0, "NETWORK", "Could not reach the server. Check your connection and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string; fields?: Record<string, string[]> };
  if (!res.ok) throw new ApiError(res.status, data.error ?? "ERROR", data.message, data.fields);
  return data as T;
}

/** A message fit to show the user for any error thrown by apiFetch. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 0) return err.message;
    if (err.status === 403 || err.status === 409) return err.message !== err.code ? err.message : "You are not allowed to do that.";
    if (err.status === 429) return "Too many attempts. Please wait a few minutes and try again.";
  }
  return "Something went wrong. Please try again.";
}

/** Like errorMessage, but shows the server's own sentence for a refused (400) request, e.g. a rule the input broke. */
export function refusalMessage(err: unknown): string {
  // A schema (zod) refusal has no sentence, only the code.
  if (err instanceof ApiError && err.status === 400 && err.message !== err.code) return err.message;
  return errorMessage(err);
}
