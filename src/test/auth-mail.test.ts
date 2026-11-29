// @vitest-environment node
import { beforeEach, afterEach, it, expect, vi } from "vitest";
const mocks = vi.hoisted(() => ({ send: vi.fn(), close: vi.fn(), create: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport: mocks.create } }));
import { sendAuthEmail } from "@/lib/auth/mail.server";
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("AUTH_SMTP_FROM", "accounts@example.test");
  vi.stubEnv("AUTH_SMTP_HOST", "smtp.example.test");
  vi.stubEnv("AUTH_SMTP_PASSWORD", "test-only-password");
  vi.stubEnv("APP_ORIGIN", "https://study.example.test");
  mocks.create.mockReturnValue({ sendMail: mocks.send, close: mocks.close });
  mocks.send.mockResolvedValue({ accepted: ["student@example.test"] });
});
afterEach(() => vi.unstubAllEnvs());
it("envia link de confirmação com origem confiável e token no fragmento", async () => {
  await sendAuthEmail("student@example.test", "confirm", "a".repeat(64));
  expect(mocks.send).toHaveBeenCalledWith(
    expect.objectContaining({
      to: "student@example.test",
      subject: "Confirme sua conta no StudyMind",
      text: expect.stringContaining("https://study.example.test/auth/callback#local_token="),
    }),
  );
  expect(mocks.create).toHaveBeenCalledWith(
    expect.objectContaining({ secure: true, disableFileAccess: true, disableUrlAccess: true }),
  );
  expect(mocks.close).toHaveBeenCalled();
});
it("envia recuperação e não aceita origem HTTP pública", async () => {
  await sendAuthEmail("student@example.test", "reset", "b".repeat(64));
  expect(mocks.send).toHaveBeenCalledWith(
    expect.objectContaining({ text: expect.stringContaining("/reset-password#local_token=") }),
  );
  vi.stubEnv("APP_ORIGIN", "http://unsafe.example.test");
  await expect(sendAuthEmail("student@example.test", "reset", "c".repeat(64))).rejects.toThrow(
    "HTTPS",
  );
});
it("não simula envio quando faltam credenciais ou o destinatário é rejeitado", async () => {
  mocks.send.mockResolvedValueOnce({ accepted: [] });
  await expect(sendAuthEmail("student@example.test", "confirm", "d".repeat(64))).rejects.toThrow(
    "não aceito",
  );
  vi.stubEnv("AUTH_SMTP_PASSWORD", "");
  vi.stubEnv("GMAIL_APP_PASSWORD", "");
  await expect(sendAuthEmail("student@example.test", "confirm", "e".repeat(64))).rejects.toThrow(
    "indisponível",
  );
});
