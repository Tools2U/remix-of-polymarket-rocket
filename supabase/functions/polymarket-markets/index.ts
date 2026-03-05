import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

// Strict crypto keywords — no partial matches like "eth" in "whether"
const CRYPTO_KEYWORDS = [
  'bitcoin', 'btc', 'ethereum', 'crypto', 'cryptocurrency',
  'solana', 'sol ', 'cardano', 'dogecoin', 'doge',
  'ripple', 'xrp', 'binance', 'coinbase', 'defi',
  'blockchain', 'altcoin', 'stablecoin', 'usdt', 'usdc',
  'satoshi', 'halving', 'mining', 'hash rate',
];

function isCryptoMarket(m: any): boolean {
  const q = (m.question || '').toLowerCase();
  const desc = (m.description || '').toLowerCase();
  const tags = (m.tags || []).map((t: any) => (typeof t === 'string' ? t : t?.label || '').toLowerCase());
  const combined = q + ' ' + desc + ' ' + tags.join(' ');

  return CRYPTO_KEYWORDS.some(kw => combined.includes(kw));
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Fetch markets from Polymarket Gamma API — try crypto tag first, then general
    const searches = [
      'https://gamma-api.polymarket.com/markets?closed=false&limit=100&order=volume&ascending=false&tag=crypto',
      'https://gamma-api.polymarket.com/markets?closed=false&limit=100&order=volume&ascending=false',
    ];

    let allMarkets: any[] = [];

    for (const url of searches) {
      try {
        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) {
            allMarkets = [...allMarkets, ...data];
          }
        }
      } catch (_) {
        // Try next search
      }
    }

    // Deduplicate by id
    const seen = new Set<string>();
    const unique = allMarkets.filter(m => {
      if (seen.has(m.id)) return false;
      seen.add(m.id);
      return true;
    });

    // STRICT crypto filter — no fallback to random markets
    const cryptoMarkets = unique.filter(isCryptoMarket);

    const markets = cryptoMarkets.map((m: any) => ({
      id: m.id,
      question: m.question,
      slug: m.slug,
      endDate: m.endDate,
      outcomePrices: m.outcomePrices,
      outcomes: m.outcomes,
      volume: m.volume || '0',
      liquidity: m.liquidity || '0',
      active: m.active,
      closed: m.closed,
    }));

    return new Response(JSON.stringify({ markets, total: markets.length }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    return new Response(JSON.stringify({ error: msg, markets: [], total: 0 }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
