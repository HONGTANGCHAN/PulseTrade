import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { createServer as createViteServer } from "vite";
import { getMarketData } from "./shared/market.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isDevelopment = process.argv.includes("--dev");
const port = Number(process.env.PORT) || 5173;
const app = express();

app.get("/api/market", async (_request, response) => {
  const payload = await getMarketData();

  if (payload.quotes.length === 0) {
    response.status(502).json({
      message: "目前無法取得市場行情，請稍後再試。",
      failures: payload.failures,
    });
    return;
  }

  response.set("Cache-Control", "no-store");
  response.json(payload);
});

if (isDevelopment) {
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: "spa",
  });
  app.use(vite.middlewares);
} else {
  const distPath = path.join(__dirname, "dist");
  app.use(express.static(distPath));
  app.use((request, response, next) => {
    if (request.method !== "GET" || request.path.startsWith("/api/")) {
      next();
      return;
    }
    response.sendFile(path.join(distPath, "index.html"));
  });
}

app.listen(port, "0.0.0.0", () => {
  const mode = isDevelopment ? "開發模式" : "正式模式";
  console.log(`PulseTrade 已啟動（${mode}）：http://localhost:${port}`);
});
