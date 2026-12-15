import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";

export class HttpError extends Error {
  status: number;
  code: string;
  fields?: Record<string, string[]>;

  constructor(status: number, code: string, message?: string, fields?: Record<string, string[]>) {
    super(message ?? code);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

const CONFLICT_CODES = new Set(["P2034", "40P01", "40001"]);

/**
 * True for a deadlock or serialization failure: Prisma P2034, or Postgres SQLSTATE 40P01 / 40001 as the
 * driver adapter passes it on (on the error, its `cause` or its `meta`). Retrying the request is safe.
 */
export function isConcurrencyConflict(err: unknown): boolean {
  const seen = new Set<unknown>();
  let e: unknown = err;
  while (e && typeof e === "object" && !seen.has(e)) {
    seen.add(e);
    const o = e as { code?: unknown; originalCode?: unknown; meta?: { code?: unknown }; cause?: unknown };
    if ([o.code, o.originalCode, o.meta?.code].some((c) => typeof c === "string" && CONFLICT_CODES.has(c))) return true;
    e = o.cause;
  }
  return false;
}

const concurrencyConflict = () => new HttpError(409, "CONFLICT", "Someone else is changing this at the same time. Try again.");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = (req: Request, ctx: any) => Promise<Response>;

export function withApi(handler: Handler): Handler {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch (caught) {
      const err = isConcurrencyConflict(caught) ? concurrencyConflict() : caught;
      if (err instanceof HttpError) {
        return Response.json({ error: err.code, message: err.message, fields: err.fields }, { status: err.status });
      }
      if (err instanceof ZodError) {
        const fields = err.flatten().fieldErrors as Record<string, string[]>;
        return Response.json({ error: "VALIDATION", fields }, { status: 400 });
      }
      // Let Next.js control-flow errors (redirect, notFound, ...) through; no-op for ordinary errors.
      unstable_rethrow(err);
      console.error("Unhandled API error", err);
      return Response.json({ error: "INTERNAL" }, { status: 500 });
    }
  };
}
