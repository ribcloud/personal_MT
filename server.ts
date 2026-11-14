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
  const HOST = process.env.HOST || "0.0.0.0";

  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    next();
  });

  // OTP endpoints were removed with the single-account model. Return JSON (not
  // the SPA HTML) so old clients fail explicitly.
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
