import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import process from "node:process";
import nodemailer from "nodemailer";

export function validEmail(value) {
  return typeof value === "string" && value.length <= 254
    && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value);
}

export function verificationCode() {
  return String(randomInt(0, 100000000)).padStart(8, "0");
}

export function codeDigest(secret, id, code) {
  return createHmac("sha256", secret).update(`${id}:${code}`).digest("hex");
}

export function codeMatches(secret, id, code, digest) {
  if (!/^\d{8}$/.test(code) || !/^[0-9a-f]{64}$/.test(digest)) return false;
  return timingSafeEqual(Buffer.from(codeDigest(secret, id, code), "hex"), Buffer.from(digest, "hex"));
}

function transporter() {
  if (!process.env.SMTP_USER || !process.env.SMTP_APP_PASSWORD) {
    throw new Error("Configuração de envio de e-mail ausente.");
  }
  return nodemailer.createTransport({
    service: "gmail",
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_APP_PASSWORD },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 15000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}

export const emailService = {
  async confirmation(email, code) {
    const transport = transporter();
    try {
      await transport.sendMail({
        from: process.env.SMTP_USER,
        to: email,
        subject: "Confirme seu cadastro no L4D Stats",
        text: `Seu código de confirmação é ${code}. Ele é válido por 15 minutos. Se você não solicitou o cadastro, ignore este e-mail.`,
      });
    } finally {
      transport.close();
    }
  },
  async newPlayer(email, username) {
    const transport = transporter();
    try {
      await transport.sendMail({
        from: process.env.SMTP_USER,
        to: email,
        subject: "Novo jogador no L4D Stats",
        text: `${username} entrou no L4D Stats! Acesse o site para avaliar o novo jogador.\n\nVocê pode desativar estes avisos nas configurações da sua conta.`,
      });
    } finally {
      transport.close();
    }
  },
};
