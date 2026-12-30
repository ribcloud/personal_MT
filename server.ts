import express from "express";
import path from "path";
import dotenv from "dotenv";

// Local development convenience: .env.local takes precedence, then .env.
// In production these variables come from the hosting provider.
dotenv.config({ path: ".env.local", quiet: true });
dotenv.config({ quiet: true });

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = process.env.HOST || (process.env.npm_lifecycle_event === "dev" ? "127.0.0.1" : "0.0.0.0");

  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (!isDevelopment) {
      res.setHeader("Content-Security-Policy", "default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/ https://www.recaptcha.net/recaptcha/; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://www.gstatic.com; manifest-src 'self'; worker-src 'self'; frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/ https://www.recaptcha.net/recaptcha/; connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firebaseappcheck.googleapis.com https://firebaseinstallations.googleapis.com https://www.google.com/recaptcha/ https://www.recaptcha.net/recaptcha/ https://*.europe-west1.firebasedatabase.app wss://*.europe-west1.firebasedatabase.app; upgrade-insecure-requests");
      res.setHeader("Strict-Transport-Security", "max-age=31536000");
      res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    }
    next();
  });

  // Only the staging Vercel deployment has the IAM grant for assisted recovery.
  app.post(["/api/recovery", "/api/delete-user"], express.json({ limit: "2kb" }), async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    const authorization = req.get("Authorization");
    const remove = req.path === "/api/delete-user";
    const uid = req.body?.uid;
    if (!authorization?.match(/^Bearer [\w.-]+$/) || typeof uid !== "string" || !/^[\w-]{1,128}$/.test(uid)) {
      res.status(400).json({ ok: false });
      return;
    }
    try {
      const upstream = await fetch("https://financas-mt-staging.vercel.app/api/" + (remove ? "delete-user" : "recovery"), {
        method: "POST",
        headers: { authorization, "Content-Type": "application/json" },
        body: JSON.stringify(remove ? { uid, username: req.body.username, familyId: req.body.familyId, profileId: req.body.profileId } : { uid }),
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({ ok: false });
        return;
      }
      if (remove) {
        const result = await upstream.json();
        res.status(result.ok === true ? 200 : 502).json({ok: result.ok === true});
        return;
      }
      const { link } = await upstream.json();
      if (new URL(link).origin !== "https://financas-mt-staging.firebaseapp.com") {
        throw new Error("Unexpected recovery host");
      }
      res.json({ link });
    } catch {
      res.status(502).json({ ok: false });
    }
  });

  app.all("/api/*", (_req, res) => {
    res.status(404).json({ error: "Endpoint não disponível." });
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
    app.get("/android-latest.json", (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.sendFile(path.join(distPath, "android-latest.json"));
    });
    const apk = "Financas-MT.apk";
    app.get("/" + apk, (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.type("application/vnd.android.package-archive");
      res.download(path.join(distPath, apk), apk);
    });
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
