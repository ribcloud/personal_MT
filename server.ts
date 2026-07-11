import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import nodemailer from "nodemailer";

// Simple in-memory valid OTPs dictionary. (In production, use Firebase DB or Redis)
const validOTPs: Record<string, { otp: string, expires: number }> = {};

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API router endpoints
  app.post("/api/send-otp", async (req, res) => {
    try {
      const { profileId } = req.body;
      
      if (!profileId) {
         return res.status(400).json({ error: "profileId is required" });
      }

      // Generate a 6-digit OTP
      const otp = Math.floor(100000 + Math.random() * 900000).toString();
      
      // Store locally (expires in 10 minutes)
      validOTPs[profileId] = {
        otp,
        expires: Date.now() + 10 * 60 * 1000,
      };

      // Hardcoded SMTP logic for testing as requested
      const transporter = nodemailer.createTransport({
          host: "smtp.gmail.com",
          port: 465,
          secure: true,
          auth: {
              user: "riblude@gmail.com",
              pass: "opkh jngf ejzv tujp"
          }
      });

      await transporter.sendMail({
          from: `"My Finance App" <riblude@gmail.com>`,
          to: "riblude@gmail.com",
          subject: "Redefinir PIN de Administrador (Finanças)",
          text: `Seu código de confirmação (OTP) para alterar o PIN do Administrador é: ${otp}. \n\nEste código expira em 10 minutos.`,
          html: `<p>Seu código de confirmação (OTP) para alterar o PIN do Administrador é: <strong>${otp}</strong>.</p><p>Este código expira em 10 minutos.</p>`,
      });

      console.log("OTP Sent via SMTP!");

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
      return res.status(400).json({ error: "Nenhum código OTP foi solicitado." });
    }

    if (Date.now() > record.expires) {
      delete validOTPs[profileId];
      return res.status(400).json({ error: "O código OTP expirou." });
    }

    if (record.otp !== otp) {
      return res.status(400).json({ error: "O código OTP está incorreto." });
    }

    // Success
    delete validOTPs[profileId];
    res.json({ success: true });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
