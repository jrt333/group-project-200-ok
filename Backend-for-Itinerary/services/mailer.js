import nodemailer from "nodemailer";

let cachedTransporter = null;
let cachedTransporterKey = null;

/**
 * Build (or reuse) a nodemailer SMTP transporter from env.
 *
 * Returns null when SMTP credentials are blank — callers MUST treat null as
 * "mailer disabled" (logs the would-be email body) rather than failing the
 * pipeline. This keeps local dev / CI from needing real credentials.
 */
export function getTransporter() {
  const host = (process.env.SMTP_HOST || "").trim();
  const port = Number(process.env.SMTP_PORT) || 0;
  const user = (process.env.SMTP_USER || "").trim();
  const pass = (process.env.SMTP_PASS || "").trim();
  const secure = String(process.env.SMTP_SECURE ?? "true").toLowerCase() !== "false";
  if (!host || !port || !user || !pass) return null;
  const key = `${host}:${port}:${user}:${secure}`;
  if (cachedTransporter && cachedTransporterKey === key) return cachedTransporter;
  cachedTransporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });
  cachedTransporterKey = key;
  return cachedTransporter;
}

function getFromAddress() {
  const explicit = (process.env.SMTP_FROM || "").trim();
  if (explicit) return explicit;
  const user = (process.env.SMTP_USER || "").trim();
  if (!user) return null;
  return `"Itinerary AI Monitor" <${user}>`;
}

/**
 * Send an alert email. Returns:
 *   - { sent: true, info } on success
 *   - { sent: false, reason: "no-creds" } when SMTP is unconfigured
 *   - { sent: false, reason: "no-recipient" } when METRICS_OPS_EMAIL is blank
 *   - throws on transport-level errors so the caller can record sendStatus="failed"
 */
export async function sendAlertEmail({ subject, text, html }) {
  const transporter = getTransporter();
  if (!transporter) {
    console.warn(
      `[mailer] SMTP not configured, would have sent: ${subject}\n` +
        text.split("\n").slice(0, 12).join("\n")
    );
    return { sent: false, reason: "no-creds" };
  }
  const to = (process.env.METRICS_OPS_EMAIL || "").trim();
  if (!to) {
    console.warn(`[mailer] METRICS_OPS_EMAIL blank, would have sent: ${subject}`);
    return { sent: false, reason: "no-recipient" };
  }
  const from = getFromAddress();
  const info = await transporter.sendMail({ from, to, subject, text, html });
  return { sent: true, info };
}
