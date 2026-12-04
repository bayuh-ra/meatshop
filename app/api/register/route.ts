import { auth } from "../../../lib/auth/auth";
import { createUserWithPassword } from "../../../lib/auth/create-user";
import { registerSchema } from "../../../schema/auth";
import { withApi } from "../../../lib/http";
import { clientIp } from "../../../lib/client-ip";
import { rateLimit } from "../../../lib/rate-limit";

// Public customer registration. The account type is always "customer": any
// userType in the request body is ignored (registerSchema strips unknown keys).
export const POST = withApi(async (req) => {
  await rateLimit(`register:${clientIp(req.headers)}`, 3600, 5);

  const input = registerSchema.parse(await req.json().catch(() => ({})));

  await createUserWithPassword({
    email: input.email,
    password: input.password,
    name: `${input.firstName} ${input.lastName}`,
    userType: "customer",
    customer: { firstName: input.firstName, lastName: input.lastName, mobile: input.mobile },
  });

  const res = Response.json({ ok: true }, { status: 201 });

  // Sign the new customer in and pass the session cookie(s) through.
  try {
    const signedIn = await auth.api.signInEmail({
      body: { email: input.email, password: input.password },
      headers: req.headers,
      asResponse: true,
    });
    signedIn.headers.getSetCookie().forEach((c) => res.headers.append("set-cookie", c));
  } catch (err) {
    // The account exists; the customer can still sign in manually.
    console.error("Auto sign-in after registration failed", err);
  }
  return res;
});
