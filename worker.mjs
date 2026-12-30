import { getMarketData } from "./shared/market.mjs";

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

/**
 * Cloudflare Worker 對外提供 /api/market，其餘請求交給靜態資產。
 * Yahoo 請求在 Worker 內執行，因此瀏覽器不需要繞過 CORS 或暴露代理商。
 */
export default {
  async fetch(request, environment) {
    const url = new URL(request.url);

    if (url.pathname === "/api/market") {
      if (request.method !== "GET") {
        return new Response(
          JSON.stringify({ message: "Method Not Allowed" }),
          { status: 405, headers: JSON_HEADERS },
        );
      }

      try {
        const payload = await getMarketData();
        if (payload.quotes.length === 0) {
          return new Response(
            JSON.stringify({
              message: "目前無法取得市場行情，請稍後再試。",
              failures: payload.failures,
            }),
            { status: 502, headers: JSON_HEADERS },
          );
        }
        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: JSON_HEADERS,
        });
      } catch (error) {
        return new Response(
          JSON.stringify({
            message: "目前無法取得市場行情，請稍後再試。",
            detail: error instanceof Error ? error.message : String(error),
          }),
          { status: 502, headers: JSON_HEADERS },
        );
      }
    }

    return environment.ASSETS.fetch(request);
  },
};
