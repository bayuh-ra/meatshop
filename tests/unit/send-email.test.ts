import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const envMock = vi.hoisted(() => ({ RESEND_API_KEY: undefined as string | undefined, EMAIL_FROM: "Meat Shop <no-reply@localhost>" }));
const send = vi.hoisted(() => vi.fn());
const ResendCtor = vi.hoisted(() => vi.fn());

vi.mock("../../src/env", () => ({ env: envMock }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
    constructor(key: string) {
      ResendCtor(key);
    }
  },
}));

import { sendEmail } from "../../src/server/email/send";

const react = createElement("p", null, "Hello there");

describe("sendEmail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    envMock.RESEND_API_KEY = undefined;
  });
  afterEach(() => vi.restoreAllMocks());

  it("without RESEND_API_KEY logs recipient, subject and text, and resolves id null", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const res = await sendEmail({ to: "ana@shop.com", subject: "Reset", react });
    expect(res).toEqual({ id: null });
    expect(send).not.toHaveBeenCalled();
    const logged = info.mock.calls.map((c) => c.join(" ")).join("\n");
    expect(logged).toContain("[email] to=ana@shop.com subject=Reset");
    expect(logged).toContain("Hello there");
  });

  it("without RESEND_API_KEY in production throws and logs nothing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await expect(sendEmail({ to: "ana@shop.com", subject: "Reset", react })).rejects.toThrow(/RESEND_API_KEY/);
    expect(info).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("with RESEND_API_KEY calls Resend once with from: env.EMAIL_FROM", async () => {
    envMock.RESEND_API_KEY = "re_test";
    send.mockResolvedValue({ data: { id: "msg_1" }, error: null });
    const res = await sendEmail({ to: "ana@shop.com", subject: "Reset", react });
    expect(res).toEqual({ id: "msg_1" });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ from: envMock.EMAIL_FROM, to: "ana@shop.com", subject: "Reset" });
  });

  it("throws when Resend returns an error", async () => {
    envMock.RESEND_API_KEY = "re_test";
    send.mockResolvedValue({ data: null, error: { message: "bad" } });
    await expect(sendEmail({ to: "a@b.co", subject: "S", react })).rejects.toThrow("bad");
  });
});
