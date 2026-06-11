import crypto from "crypto";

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

function parseCookies(cookieHeader = "") {
  return Object.fromEntries(
    cookieHeader
      .split(";")
      .map((cookie) => cookie.trim().split("="))
      .filter(([name, value]) => name && value)
      .map(([name, value]) => [name, decodeURIComponent(value)])
  );
}

function clearCookie(name: string) {
  return `${name}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { profileId, otp } = req.body || {};
    if (!profileId || !otp) {
      return res.status(400).json({ error: "profileId and otp are required" });
    }

    const session = parseCookies(req.headers.cookie).otp_session;
    if (!session) {
      return res.status(400).json({ error: "Nenhum codigo OTP foi solicitado." });
    }

    const [token, tokenSignature] = session.split(".");
    if (!token || !tokenSignature || sign(token) !== tokenSignature) {
      res.setHeader("Set-Cookie", clearCookie("otp_session"));
      return res.status(400).json({ error: "Sessao OTP invalida." });
    }

    const record = JSON.parse(Buffer.from(token, "base64url").toString("utf8"));
    if (record.profileId !== profileId) {
      return res.status(400).json({ error: "Codigo OTP nao pertence a este perfil." });
    }

    if (Date.now() > record.expires) {
      res.setHeader("Set-Cookie", clearCookie("otp_session"));
      return res.status(400).json({ error: "O codigo OTP expirou." });
    }

    if (sign(String(otp)) !== record.otpHash) {
      return res.status(400).json({ error: "O codigo OTP esta incorreto." });
    }

    res.setHeader("Set-Cookie", clearCookie("otp_session"));
    return res.json({ success: true });
  } catch (err: any) {
    console.error("Error verifying OTP:", err);
    return res.status(500).json({ error: err.message || "Erro ao verificar OTP." });
  }
}
