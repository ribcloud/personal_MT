import crypto from "crypto";
import nodemailer from "nodemailer";

const OTP_TTL_MS = 10 * 60 * 1000;

function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not configured`);
  }
  return value;
}

function sign(value: string) {
  return crypto
    .createHmac("sha256", requiredEnv("OTP_SECRET"))
    .update(value)
    .digest("hex");
}

function serializeCookie(name: string, value: string, maxAgeSeconds: number) {
  return [
    `${name}=${encodeURIComponent(value)}`,
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${maxAgeSeconds}`,
  ].join("; ");
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { profileId } = req.body || {};
    if (!profileId) {
      return res.status(400).json({ error: "profileId is required" });
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expires = Date.now() + OTP_TTL_MS;
    const otpHash = sign(otp);
    const token = Buffer.from(JSON.stringify({ profileId, otpHash, expires })).toString("base64url");
    const tokenSignature = sign(token);

    const transporter = nodemailer.createTransport({
      host: requiredEnv("SMTP_HOST"),
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === "true",
      auth: {
        user: requiredEnv("SMTP_USER"),
        pass: requiredEnv("SMTP_PASS"),
      },
    });

    const to = process.env.OTP_TO_EMAIL || requiredEnv("SMTP_USER");
    const from = process.env.SMTP_FROM || requiredEnv("SMTP_USER");

    await transporter.sendMail({
      from,
      to,
      subject: "Redefinir PIN de Administrador (Financas)",
      text: `Seu codigo de confirmacao (OTP) para alterar o PIN do Administrador e: ${otp}.\n\nEste codigo expira em 10 minutos.`,
      html: `<p>Seu codigo de confirmacao (OTP) para alterar o PIN do Administrador e: <strong>${otp}</strong>.</p><p>Este codigo expira em 10 minutos.</p>`,
    });

    res.setHeader(
      "Set-Cookie",
      serializeCookie("otp_session", `${token}.${tokenSignature}`, OTP_TTL_MS / 1000)
    );
    return res.json({ success: true, message: "OTP enviado com sucesso!" });
  } catch (err: any) {
    console.error("Error sending OTP:", err);
    return res.status(500).json({ error: err.message || "Erro ao enviar OTP." });
  }
}
