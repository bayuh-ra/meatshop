import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, sendEmail } = vi.hoisted(() => ({
  prisma: { user: { findUnique: vi.fn() } },
  sendEmail: vi.fn(),
}));
vi.mock("../../lib/db", () => ({ prisma }));
vi.mock("../../lib/email/send", () => ({ sendEmail }));

import { sendVerificationEmailFor } from "../../lib/auth/verification-email";

const user = { id: "u1", email: "ana@shop.com", name: "Ana" };
const url = "http://localhost:3100/api/auth/verify-email?token=t&callbackURL=%2Femail-verified";

beforeEach(() => {
  vi.clearAllMocks();
  sendEmail.mockResolvedValue({ id: null });
});

describe("sendVerificationEmailFor", () => {
  it("sends customers the confirm-your-email message with the link", async () => {
    prisma.user.findUnique.mockResolvedValue({ userType: "customer" });
    await sendVerificationEmailFor({ user, url });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const msg = sendEmail.mock.calls[0][0];
    expect(msg).toMatchObject({ to: "ana@shop.com", subject: "Confirm your email" });
    expect(msg.react.props.url).toBe(url);
  });

  it("sends staff the team invite carrying the same link", async () => {
    prisma.user.findUnique.mockResolvedValue({ userType: "branch_staff" });
    await sendVerificationEmailFor({ user, url });
    const msg = sendEmail.mock.calls[0][0];
    expect(msg.subject).toBe("You have been added to the Meat Shop team");
    expect(msg.react.props.url).toBe(url);
  });

  it("points a link that lands on the shop home at the Email confirmed page", async () => {
    // Login no longer sends a callbackURL, so Better Auth builds the link with callbackURL=/.
    prisma.user.findUnique.mockResolvedValue({ userType: "customer" });
    await sendVerificationEmailFor({ user, url: "http://localhost:3100/api/auth/verify-email?token=t&callbackURL=%2F" });
    const link = new URL(sendEmail.mock.calls[0][0].react.props.url);
    expect(link.searchParams.get("callbackURL")).toBe("/email-verified");
    expect(link.searchParams.get("token")).toBe("t");
  });

  it("adds the Email confirmed page when the link has no landing page", async () => {
    prisma.user.findUnique.mockResolvedValue({ userType: "customer" });
    await sendVerificationEmailFor({ user, url: "http://localhost:3100/api/auth/verify-email?token=t" });
    expect(new URL(sendEmail.mock.calls[0][0].react.props.url).searchParams.get("callbackURL")).toBe("/email-verified");
  });

  it("never throws when sending fails", async () => {
    prisma.user.findUnique.mockResolvedValue({ userType: "customer" });
    sendEmail.mockRejectedValue(new Error("smtp"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(sendVerificationEmailFor({ user, url })).resolves.toBeUndefined();
  });
});
