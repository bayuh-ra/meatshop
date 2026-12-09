import { auth } from "../../../lib/auth/auth";
import { VERIFIED_CALLBACK } from "../../../constants/auth";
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
    username: input.username,
    password: input.password,
    name: `${input.firstName} ${input.lastName}`,
    userType: "customer",
    customer: { firstName: input.firstName, lastName: input.lastName, mobile: input.mobile },
  });

  // No session yet: the customer must confirm their email before logging in.
  try {
    await auth.api.sendVerificationEmail({ body: { email: input.email, callbackURL: VERIFIED_CALLBACK } });
  } catch (err) {
    // The account exists; logging in later sends a fresh link.
    console.error("Verification email after registration failed", err);
  }
  return Response.json({ ok: true, verificationSent: true }, { status: 201 });
});
