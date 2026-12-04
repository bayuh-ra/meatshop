import type { ReactElement } from "react";
import { render } from "@react-email/components";
import { Resend } from "resend";
import { env } from "../../env";

/**
 * Sends an email through Resend. Without RESEND_API_KEY (development and test only) the
 * message is printed to the server console instead, so links can be tested. In production
 * it throws rather than print, because the text holds reset links and recipients.
 */
export async function sendEmail(input: { to: string; subject: string; react: ReactElement }): Promise<{ id: string | null }> {
  if (!env.RESEND_API_KEY) {
    if (process.env.NODE_ENV === "production") throw new Error("RESEND_API_KEY is not set; refusing to send or log email in production");
    const text = await render(input.react, { plainText: true });
    console.info(`[email] to=${input.to} subject=${input.subject}\n${text}`);
    return { id: null };
  }
  const resend = new Resend(env.RESEND_API_KEY);
  const { data, error } = await resend.emails.send({
    from: env.EMAIL_FROM,
    to: input.to,
    subject: input.subject,
    react: input.react,
  });
  if (error) throw new Error(error.message);
  return { id: data?.id ?? null };
}
