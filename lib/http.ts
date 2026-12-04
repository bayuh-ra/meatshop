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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = (req: Request, ctx: any) => Promise<Response>;

export function withApi(handler: Handler): Handler {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch (err) {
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
