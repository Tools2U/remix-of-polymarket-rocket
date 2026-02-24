import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

// Polymarket CLOB API endpoints
const CLOB_BASE = "https://clob.polymarket.com";

interface OrderRequest {
  marketId: string;
  side: "BUY" | "SELL";
  outcome: "YES" | "NO";
  price: number;
  size: number;
  strategyId: string;
}

// HMAC-SHA256 signing for Polymarket CLOB API
async function signRequest(
  method: string,
  path: string,
  body: string,
  apiKey: string,
  apiSecret: string,
  passphrase: string,
  timestamp: string,
): Promise<string> {
  const message = timestamp + method + path + body;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(apiSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return btoa(String.fromCharCode(...new Uint8Array(signature)));
}

async function makeAuthenticatedRequest(
  method: string,
  path: string,
  body: Record<string, unknown> | null,
  apiKey: string,
  apiSecret: string,
  passphrase: string,
): Promise<Response> {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const bodyStr = body ? JSON.stringify(body) : "";
  const signature = await signRequest(method, path, bodyStr, apiKey, apiSecret, passphrase, timestamp);

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "POLY_API_KEY": apiKey,
    "POLY_SIGNATURE": signature,
    "POLY_TIMESTAMP": timestamp,
    "POLY_PASSPHRASE": passphrase,
  };

  const url = `${CLOB_BASE}${path}`;
  const res = await fetch(url, {
    method,
    headers,
    body: body ? bodyStr : undefined,
  });

  return res;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Load secrets
    const apiKey = Deno.env.get("POLYMARKET_API_KEY");
    const apiSecret = Deno.env.get("POLYMARKET_API_SECRET");
    const passphrase = Deno.env.get("POLYMARKET_API_PASSPHRASE");

    if (!apiKey || !apiSecret || !passphrase) {
      return new Response(JSON.stringify({
        error: "API keys not configured",
        status: "awaiting_keys",
        message: "Add POLYMARKET_API_KEY, POLYMARKET_API_SECRET, and POLYMARKET_API_PASSPHRASE to enable trading.",
      }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json();
    const { action } = body;

    // Health check / key validation
    if (action === "check") {
      const res = await makeAuthenticatedRequest("GET", "/auth/api-key", null, apiKey, apiSecret, passphrase);
      const data = await res.json();
      return new Response(JSON.stringify({
        status: res.ok ? "connected" : "auth_failed",
        data,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Get order book for a market
    if (action === "orderbook") {
      const { tokenId } = body;
      const res = await fetch(`${CLOB_BASE}/book?token_id=${tokenId}`);
      const data = await res.json();
      return new Response(JSON.stringify(data), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Place order
    if (action === "order") {
      const { tokenId, side, price, size, orderType = "GTC" } = body as {
        tokenId: string;
        side: "BUY" | "SELL";
        price: number;
        size: number;
        orderType?: string;
      };

      if (!tokenId || !side || !price || !size) {
        return new Response(JSON.stringify({ error: "Missing required fields: tokenId, side, price, size" }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Validate price bounds
      if (price < 0.01 || price > 0.99) {
        return new Response(JSON.stringify({ error: "Price must be between 0.01 and 0.99" }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const orderPayload = {
        tokenID: tokenId,
        price,
        size,
        side,
        type: orderType,
      };

      console.log(`Placing ${side} order: ${size} @ ${price} on ${tokenId}`);

      const res = await makeAuthenticatedRequest("POST", "/order", orderPayload, apiKey, apiSecret, passphrase);
      const data = await res.json();

      if (!res.ok) {
        console.error("Order placement failed:", data);
        return new Response(JSON.stringify({
          error: "Order placement failed",
          details: data,
        }), {
          status: res.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      console.log("Order placed successfully:", data);
      return new Response(JSON.stringify({
        status: "filled",
        order: data,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Cancel order
    if (action === "cancel") {
      const { orderId } = body;
      const res = await makeAuthenticatedRequest("DELETE", `/order/${orderId}`, null, apiKey, apiSecret, passphrase);
      const data = await res.json();
      return new Response(JSON.stringify({ status: res.ok ? "cancelled" : "failed", data }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Get open orders
    if (action === "open_orders") {
      const res = await makeAuthenticatedRequest("GET", "/orders?status=live", null, apiKey, apiSecret, passphrase);
      const data = await res.json();
      return new Response(JSON.stringify(data), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: "Unknown action. Use: check, orderbook, order, cancel, open_orders" }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    console.error("Trade function error:", msg);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
