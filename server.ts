import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import nodemailer from "nodemailer";

const validOTPs: Record<string, { otp: string; expires: number }> = {};

function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not configured`);
  }
  return value;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  app.post("/api/send-otp", async (req, res) => {
    try {
      const { profileId } = req.body;

      if (!profileId) {
        return res.status(400).json({ error: "profileId is required" });
      }

      const otp = Math.floor(100000 + Math.random() * 900000).toString();

      validOTPs[profileId] = {
        otp,
        expires: Date.now() + 10 * 60 * 1000,
      };

      const transporter = nodemailer.createTransport({
        host: requiredEnv("SMTP_HOST"),
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === "true",
        auth: {
          user: requiredEnv("SMTP_USER"),
          pass: requiredEnv("SMTP_PASS"),
        },
      });

      await transporter.sendMail({
        from: process.env.SMTP_FROM || requiredEnv("SMTP_USER"),
        to: process.env.OTP_TO_EMAIL || requiredEnv("SMTP_USER"),
        subject: "Redefinir PIN de Administrador (Financas)",
        text: `Seu codigo de confirmacao (OTP) para alterar o PIN do Administrador e: ${otp}.\n\nEste codigo expira em 10 minutos.`,
        html: `<p>Seu codigo de confirmacao (OTP) para alterar o PIN do Administrador e: <strong>${otp}</strong>.</p><p>Este codigo expira em 10 minutos.</p>`,
      });

      res.json({ success: true, message: "OTP enviado com sucesso!" });
    } catch (err: any) {
      console.error("Error sending OTP:", err);
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/verify-otp", (req, res) => {
    const { profileId, otp } = req.body;
    const record = validOTPs[profileId];

    if (!record) {
      return res.status(400).json({ error: "Nenhum codigo OTP foi solicitado." });
    }

    if (Date.now() > record.expires) {
      delete validOTPs[profileId];
      return res.status(400).json({ error: "O codigo OTP expirou." });
    }

    if (record.otp !== otp) {
      return res.status(400).json({ error: "O codigo OTP esta incorreto." });
    }

    delete validOTPs[profileId];
    res.json({ success: true });
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
