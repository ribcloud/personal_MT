import express from "express";
import path from "path";
import crypto from "crypto";
import dotenv from "dotenv";
import nodemailer from "nodemailer";

// Local development convenience: .env.local takes precedence, then .env.
// In production these variables come from the hosting provider.
dotenv.config({ path: ".env.local" });
dotenv.config();

// -----------------------------------------------------------------------------
// OTP storage (in-memory; replace with Redis/Firestore for multi-instance deploys)
// -----------------------------------------------------------------------------
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_ENTRIES = 1000;

type OtpRecord = {
  hash: string;
  expires: number;
  attempts: number;
  lastSent: number;
};

const validOTPs = new Map<string, OtpRecord>();

function hashOtp(otp: string): string {
  return crypto.createHash("sha256").update(otp).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  return bufferA.length === bufferB.length && crypto.timingSafeEqual(bufferA, bufferB);
}

function normalizeProfileId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const profileId = value.trim();
  if (!profileId || profileId.length > 128) return null;
  return profileId;
}

function cleanupExpiredOtps(now: number): void {
  for (const [key, record] of validOTPs) {
    if (record.expires <= now) validOTPs.delete(key);
  }

  // Defensive bound: profileId is user-controlled, so never let the map grow forever.
  if (validOTPs.size > OTP_MAX_ENTRIES) {
    const oldest = [...validOTPs.entries()]
      .sort(([, a], [, b]) => a.lastSent - b.lastSent)
      .slice(0, validOTPs.size - OTP_MAX_ENTRIES);
    for (const [key] of oldest) validOTPs.delete(key);
  }
}

function getSmtpConfig() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const port = Number(process.env.SMTP_PORT ?? 587);

  if (!host || !user || !pass) {
    return null;
  }

  return {
    host,
    port,
    secure: port === 465,
    user,
    pass,
    from: process.env.SMTP_FROM || user,
  };
}

type AuthenticatedUser = { uid: string; email: string };

/**
 * Verifies a Firebase ID token through Identity Toolkit. This keeps the OTP
 * endpoints tied to a real signed-in account without shipping Admin SDK
 * credentials. For a multi-instance/production deployment, prefer the Admin
 * SDK or a Cloud Function.
 */
async function verifyFirebaseIdToken(authorization: string | undefined): Promise<AuthenticatedUser | null> {
  if (!authorization?.startsWith("Bearer ")) return null;

  const apiKey = process.env.FIREBASE_WEB_API_KEY;
  if (!apiKey) return null;

  const idToken = authorization.slice("Bearer ".length).trim();
  if (!idToken) return null;

  try {
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      }
    );

    if (!response.ok) return null;
    const data = (await response.json()) as {
      users?: Array<{ localId?: string; email?: string }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user.email) return null;
    return { uid: user.localId, email: user.email };
  } catch (err) {
    console.error("Could not verify Firebase ID token:", err);
    return null;
  }
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = process.env.HOST || "0.0.0.0";

  app.disable("x-powered-by");
  app.use(express.json({ limit: "10kb" }));
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });

  // API router endpoints
  app.post("/api/send-otp", async (req, res) => {
    const profileId = normalizeProfileId(req.body?.profileId);
    if (!profileId) {
      return res.status(400).json({ error: "profileId é obrigatório." });
    }

    if (!process.env.FIREBASE_WEB_API_KEY) {
      return res.status(503).json({ error: "A verificação de conta não está configurada." });
    }

    const authenticatedUser = await verifyFirebaseIdToken(req.headers.authorization);
    if (!authenticatedUser) {
      return res.status(401).json({ error: "Sessão inválida. Inicie sessão novamente." });
    }

    const smtp = getSmtpConfig();
    if (!smtp) {
      return res.status(503).json({
        error: "O envio de OTP não está configurado neste servidor.",
      });
    }

    // Scope OTPs to the authenticated Firebase account, not just the profile id.
    const otpKey = `${authenticatedUser.uid}:${profileId}`;
    const now = Date.now();
    cleanupExpiredOtps(now);

    const previous = validOTPs.get(otpKey);
    if (previous && now - previous.lastSent < OTP_RESEND_COOLDOWN_MS) {
      return res.status(429).json({
        error: "Aguarde um minuto antes de solicitar um novo código.",
      });
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    validOTPs.set(otpKey, {
      hash: hashOtp(otp),
      expires: now + OTP_TTL_MS,
      attempts: 0,
      lastSent: now,
    });

    try {
      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        auth: { user: smtp.user, pass: smtp.pass },
      });

      await transporter.sendMail({
        from: `"Finanças MT" <${smtp.from}>`,
        to: authenticatedUser.email,
        subject: "Redefinir PIN de Administrador (Finanças MT)",
        text: `O seu código de confirmação é: ${otp}. Expira em 10 minutos. Se não pediu este código, ignore este e-mail.`,
        html: `<p>O seu código de confirmação é: <strong>${otp}</strong>.</p><p>Expira em 10 minutos. Se não pediu este código, ignore este e-mail.</p>`,
      });

      console.log("OTP sent via SMTP.");
      return res.json({ success: true, message: "Código enviado com sucesso." });
    } catch (err) {
      validOTPs.delete(otpKey);
      console.error("Error sending OTP:", err);
      return res.status(500).json({ error: "Não foi possível enviar o código." });
    }
  });

  app.post("/api/verify-otp", async (req, res) => {
    const profileId = normalizeProfileId(req.body?.profileId);
    const otp = typeof req.body?.otp === "string" ? req.body.otp.trim() : "";

    if (!profileId || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({ error: "Dados de verificação inválidos." });
    }

    if (!process.env.FIREBASE_WEB_API_KEY) {
      return res.status(503).json({ error: "A verificação de conta não está configurada." });
    }

    const authenticatedUser = await verifyFirebaseIdToken(req.headers.authorization);
    if (!authenticatedUser) {
      return res.status(401).json({ error: "Sessão inválida. Inicie sessão novamente." });
    }

    const otpKey = `${authenticatedUser.uid}:${profileId}`;
    const now = Date.now();
    cleanupExpiredOtps(now);

    const record = validOTPs.get(otpKey);
    if (!record || now > record.expires) {
      if (record) validOTPs.delete(otpKey);
      return res.status(400).json({ error: "Código inválido ou expirado." });
    }

    record.attempts += 1;
    if (record.attempts > OTP_MAX_ATTEMPTS) {
      validOTPs.delete(otpKey);
      return res.status(429).json({ error: "Demasiadas tentativas. Peça um novo código." });
    }

    if (!safeEqual(record.hash, hashOtp(otp))) {
      return res.status(400).json({ error: "Código inválido ou expirado." });
    }

    validOTPs.delete(otpKey);
    return res.json({ success: true });
  });

  // Default to the production static server. Only enable Vite middleware when
  // explicitly running the dev workflow, so `node dist-server/server.cjs` and
  // `npm start` can never accidentally expose the Vite dev server.
  const isDevelopment =
    process.env.NODE_ENV === "development" || process.env.npm_lifecycle_event === "dev";

  if (isDevelopment) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath, { index: false }));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
