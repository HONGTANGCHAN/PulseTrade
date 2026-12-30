import { getMarketData } from "./shared/market.mjs";

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

/**
 * Cloudflare Worker exposes /api/market and forwards all other requests to
 * static assets. Yahoo requests run inside the Worker, so the browser does not
 * need to bypass CORS or expose a proxy provider.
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
              message: "Market data is currently unavailable. Please try again shortly.",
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
            message: "Market data is currently unavailable. Please try again shortly.",
            detail: error instanceof Error ? error.message : String(error),
          }),
          { status: 502, headers: JSON_HEADERS },
        );
      }
    }

    return environment.ASSETS.fetch(request);
  },
};
