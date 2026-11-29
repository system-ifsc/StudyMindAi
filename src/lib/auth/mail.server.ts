import nodemailer from "nodemailer";
import { z } from "zod";

export async function sendAuthEmail(to: string, purpose: "confirm" | "reset", token: string) {
  const sender = process.env["AUTH_SMTP_FROM"] || process.env["GMAIL_SENDER"];
  const host = process.env["AUTH_SMTP_HOST"] || "smtp.gmail.com";
  const password =
    process.env["AUTH_SMTP_PASSWORD"] || process.env["GMAIL_APP_PASSWORD"]?.replace(/\s/g, "");
  const origin =
    process.env["APP_ORIGIN"] ||
    (process.env["NODE_ENV"] !== "production" ? "http://localhost:8080" : "");
  if (!sender || !z.email().safeParse(sender).success || !password || !origin)
    throw new Error(
      "Envio de e-mail indisponível. Configure o serviço de e-mail e APP_ORIGIN no servidor.",
    );
  const base = new URL(origin);
  if (
    base.protocol !== "https:" &&
    !(base.protocol === "http:" && ["localhost", "127.0.0.1"].includes(base.hostname))
  )
    throw new Error("APP_ORIGIN deve usar HTTPS.");
  const url = new URL(purpose === "confirm" ? "/auth/callback" : "/reset-password", base);
  // Fragments do not reach server access logs or Referer headers.
  url.hash = new URLSearchParams({ local_token: token, purpose }).toString();
  const transport = nodemailer.createTransport({
    host,
    port: Number(process.env["AUTH_SMTP_PORT"] || 465),
    secure: process.env["AUTH_SMTP_SECURE"] !== "false",
    auth: { user: process.env["AUTH_SMTP_USER"] || sender, pass: password },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  try {
    const result = await transport.sendMail({
      from: { name: "StudyMind", address: sender },
      to,
      subject:
        purpose === "confirm"
          ? "Confirme sua conta no StudyMind"
          : "Redefina sua senha no StudyMind",
      text: `${purpose === "confirm" ? "Confirme seu e-mail para ativar sua conta" : "Escolha uma nova senha"}:\n\n${url.href}\n\nEste link expira em ${purpose === "confirm" ? "24 horas" : "30 minutos"} e só pode ser usado uma vez. Se não foi você, ignore este e-mail.`,
    });
    if (!result.accepted.some((address) => String(address).toLowerCase() === to.toLowerCase()))
      throw new Error("E-mail não aceito pelo servidor.");
  } finally {
    transport.close();
  }
}
