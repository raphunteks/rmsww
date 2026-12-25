import "server-only";
import nodemailer from "nodemailer";
import { AppError } from "@/lib/errors";
import { backupConfig } from "./config";

export interface MailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
}

export async function sendMail(input: { subject: string; text: string; html: string; attachments: MailAttachment[] }) {
  const smtp = backupConfig.smtp;
  const to = backupConfig.recipients;
  if (!smtp || !to.length) throw new AppError("INVALID_INPUT", "MAIL_NOT_CONFIGURED");
  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: smtp.user && smtp.pass ? { user: smtp.user, pass: smtp.pass } : undefined,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
  try {
    const info = await transporter.sendMail({
      from: smtp.from,
      to: to.join(", "),
      subject: input.subject,
      text: input.text,
      html: input.html,
      attachments: input.attachments,
    });
    const accepted = info.accepted ?? [];
    if (accepted.length === 0) {
      console.error("[rms] smtp rejected all recipients", { rejected: info.rejected });
      throw new Error("SMTP_REJECTED_ALL");
    }
    return { messageId: String(info.messageId ?? ""), accepted: accepted.length, recipients: to.length };
  } catch (e) {
    const err = e as { code?: string; responseCode?: number; command?: string; message?: string };
    console.error("[rms] smtp send failed", { code: err.code, responseCode: err.responseCode, command: err.command, message: err.message });
    throw e;
  } finally {
    transporter.close();
  }
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}
