import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

// Try multiple price sources in order of preference
async function fetchPrice(): Promise<{ price: number; priceChange: number; volume24h: number }> {
  // Source 1: CoinGecko (no geo-restrictions)
  try {
    const res = await fetch(
      'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true',
      { headers: { 'Accept': 'application/json' } }
    );
    if (res.ok) {
      const data = await res.json();
      const btc = data.bitcoin;
      return {
        price: btc.usd,
        priceChange: +(btc.usd * (btc.usd_24h_change || 0) / 100).toFixed(2),
        volume24h: btc.usd_24h_vol || 0,
      };
    }
    await res.text(); // consume body
  } catch (_) {}

  // Source 2: CryptoCompare
  try {
    const res = await fetch('https://min-api.cryptocompare.com/data/pricemultifull?fsyms=BTC&tsyms=USD');
    if (res.ok) {
      const data = await res.json();
      const raw = data.RAW?.BTC?.USD;
      if (raw) {
        return {
          price: raw.PRICE,
          priceChange: +(raw.CHANGE24HOUR || 0).toFixed(2),
          volume24h: raw.TOTALVOLUME24HTO || 0,
        };
      }
    }
    await res.text();
  } catch (_) {}

  // Source 3: Binance (may fail in US regions)
  try {
    const [priceRes, tickerRes] = await Promise.all([
      fetch('https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT'),
      fetch('https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT'),
    ]);
    if (priceRes.ok && tickerRes.ok) {
      const priceData = await priceRes.json();
      const tickerData = await tickerRes.json();
      return {
        price: parseFloat(priceData.price),
        priceChange: parseFloat(tickerData.priceChange),
        volume24h: parseFloat(tickerData.quoteVolume),
      };
    }
    await priceRes.text();
    await tickerRes.text();
  } catch (_) {}

  throw new Error('All price sources unavailable');
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const result = await fetchPrice();
    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
