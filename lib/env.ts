import { z } from "zod";
import { usernameSchema } from "../schema/auth";

// Treat empty strings (e.g. `RESEND_API_KEY=`) as unset.
const blankToUndefined = (v: unknown) => (v === "" ? undefined : v);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blankToUndefined, schema.optional());

// "true"/"false" strings from the environment; unset or blank means false.
const boolFlag = z.preprocess((v) => (v === "" || v === undefined ? "false" : v), z.enum(["true", "false"]).transform((v) => v === "true"));

export const DEFAULT_EMAIL_FROM = "Meat Shop <no-reply@localhost>";

const schema = z.object({
  DATABASE_URL: z.string().url(),
  DIRECT_URL: z.string().url(),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.string().url(),
  // Optional at runtime; the seed script requires them.
  SUPER_ADMIN_EMAIL: optional(z.string().email()),
  SUPER_ADMIN_USERNAME: optional(usernameSchema),
  SUPER_ADMIN_PASSWORD: optional(z.string().min(12)),
  EMAIL_FROM: z.preprocess(blankToUndefined, z.string().default(DEFAULT_EMAIL_FROM)),
  RESEND_API_KEY: optional(z.string().min(1)),
  // Google sign-in is disabled (code kept). Both flags must be "true" to enable; no socialProviders are configured.
  GOOGLE_SIGNIN_ENABLED: boolFlag,
  NEXT_PUBLIC_GOOGLE_SIGNIN_ENABLED: boolFlag,
});

export type Env = z.infer<typeof schema>;

// Extra requirements that only apply when NODE_ENV is "production".
function productionIssues(data: Env): string[] {
  const issues: string[] = [];
  if (!data.RESEND_API_KEY) issues.push("RESEND_API_KEY: required in production");
  if (data.EMAIL_FROM === DEFAULT_EMAIL_FROM || /@localhost/.test(data.EMAIL_FROM)) issues.push("EMAIL_FROM: must be a real sender address in production");
  if (!data.BETTER_AUTH_URL.startsWith("https://")) issues.push("BETTER_AUTH_URL: must start with https:// in production");
  return issues;
}

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment variables: ${issues}`);
  }
  if (source.NODE_ENV === "production") {
    const issues = productionIssues(result.data);
    if (issues.length > 0) throw new Error(`Invalid environment variables: ${issues.join("; ")}`);
  }
  return result.data;
}

let cached: Env | undefined;

// Validated lazily on first property access so importing this module (e.g. in
// unit tests of parseEnv) never throws when the environment is incomplete.
export const env: Env = new Proxy({} as Env, {
  get(_target, prop) {
    cached ??= parseEnv(process.env);
    return cached[prop as keyof Env];
  },
});
