import express from "express";
import path from "path";
import fs from "fs";
import { registerApiRoutes } from "./server/apiApp.ts";

// Load local .env file if present (Node 22+ native support; no-op if absent)
try {
  if (typeof process.loadEnvFile === "function" && fs.existsSync(".env")) {
    process.loadEnvFile(".env");
  }
} catch {
  // Ignore if .env is not present; runtime injects env vars directly
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  registerApiRoutes(app);

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.use((req, res, next) => {
      if (req.method === "GET" && !req.path.startsWith("/api/")) {
        return res.sendFile(path.join(distPath, "index.html"));
      }
      return next();
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
