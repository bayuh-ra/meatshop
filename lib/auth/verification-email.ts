import { createElement } from "react";
import StaffInvite from "../../components/email/staff-invite";
import VerifyEmail from "../../components/email/verify-email";
import { prisma } from "../db";
import { sendEmail } from "../email/send";

/**
 * Better Auth's sendVerificationEmail hook. Customers get "Confirm your email"; staff and
 * riders (created by an admin) get the team invite, which carries the same link.
 * Never throws: a send failure must not reveal whether an account exists.
 */
export async function sendVerificationEmailFor({ user, url }: { user: { id: string; email: string; name: string }; url: string }) {
  try {
    const row = await prisma.user.findUnique({ where: { id: user.id }, select: { userType: true } });
    const isCustomer = !row || row.userType === "customer";
    await sendEmail(
      isCustomer
        ? { to: user.email, subject: "Confirm your email", react: createElement(VerifyEmail, { name: user.name, url }) }
        : { to: user.email, subject: "You have been added to the Meat Shop team", react: createElement(StaffInvite, { name: user.name, url }) },
    );
  } catch (err) {
    console.error("[auth] failed to send verification email", err);
  }
}
