import nodemailer from "nodemailer";
import { env } from "@/env";

export class EmailDeliveryError extends Error {
  code: "PROVIDER_RATE_LIMIT" | "DELIVERY_FAILED";
  statusCode?: number;

  constructor(message: string, code: "PROVIDER_RATE_LIMIT" | "DELIVERY_FAILED", statusCode?: number) {
    super(message);
    this.name = "EmailDeliveryError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

const transporter = nodemailer.createTransport({
  host: env.EMAIL_HOST,
  port: env.EMAIL_PORT,
  secure: false, // true for 465, false for other ports
  pool: true,
  maxConnections: 1,
  rateDelta: 1000,
  rateLimit: 2,
  auth: {
    user: env.EMAIL_FROM,
    pass: env.EMAIL_PASSWORD,
  },
});

interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
  headers?: Record<string, string>;
}

async function sendViaResend({ to, subject, html, text, headers }: SendEmailOptions) {
  const apiKey = env.RESEND_API_KEY;
  if (!apiKey) {
    throw new EmailDeliveryError("Resend API key is not configured.", "DELIVERY_FAILED");
  }

  const from = env.RESEND_FROM || env.EMAIL_FROM;
  const payload = {
    from,
    to: [to],
    subject,
    html,
    text: text || html.replace(/<[^>]*>/g, ""),
    ...(headers ? { headers } : {}),
  };

  const attempt = async () =>
    fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

  let res = await attempt();
  // Resend defaults to 2 req/sec; wait briefly and retry once on 429 burst limits.
  if (res.status === 429) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    res = await attempt();
  }

  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    const lower = bodyText.toLowerCase();
    if (
      res.status === 429 ||
      lower.includes("rate_limit") ||
      lower.includes("daily_quota") ||
      lower.includes("quota")
    ) {
      console.error("Resend rate/quota limit:", res.status, bodyText);
      throw new EmailDeliveryError(
        "Email delivery is temporarily limited by Resend. Please wait and try again.",
        "PROVIDER_RATE_LIMIT",
        res.status,
      );
    }

    console.error("Resend delivery failed:", res.status, bodyText);
    throw new EmailDeliveryError(
      `Resend failed (${res.status}): ${bodyText || "Unknown error"}`,
      "DELIVERY_FAILED",
      res.status,
    );
  }
}

export async function sendEmail({ to, subject, html, text, headers }: SendEmailOptions) {
  if (env.RESEND_API_KEY) {
    return sendViaResend({ to, subject, html, text, headers });
  }

  try {
    await transporter.sendMail({
      from: env.EMAIL_FROM,
      to,
      subject,
      html,
      text: text || html.replace(/<[^>]*>/g, ""), // Strip HTML for plain text fallback
      headers,
    });
  } catch (error) {
    const smtpError = error as {
      responseCode?: number;
      response?: string;
      message?: string;
    };
    const responseText = (smtpError.response || smtpError.message || "").toLowerCase();

    if (
      smtpError.responseCode === 550 ||
      responseText.includes("unusual sending activity detected") ||
      responseText.includes("outgoing rate has exceeded") ||
      responseText.includes("blocked")
    ) {
      console.error("SMTP provider rate/block detected:", error);
      throw new EmailDeliveryError(
        "Email delivery is temporarily limited by our mail provider. Please wait a few minutes and try again.",
        "PROVIDER_RATE_LIMIT",
        smtpError.responseCode,
      );
    }

    console.error("Failed to send email:", error);
    throw new EmailDeliveryError(
      "We couldn't send the verification email right now. Please try again shortly.",
      "DELIVERY_FAILED",
      smtpError.responseCode,
    );
  }
}
