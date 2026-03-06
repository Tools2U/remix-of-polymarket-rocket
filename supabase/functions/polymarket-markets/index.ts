import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

// Strict crypto keywords — checked against question + description + slug only (NOT tags, which can be polluted by API)
const CRYPTO_KEYWORDS = [
  'bitcoin', 'btc', 'ethereum', 'eth ', 'crypto', 'cryptocurrency',
  'solana', 'cardano', 'dogecoin', 'doge',
  'ripple', 'xrp', 'binance', 'coinbase', 'defi',
  'blockchain', 'altcoin', 'stablecoin', 'usdt', 'usdc',
  'satoshi', 'halving', 'hash rate',
  'litecoin', 'polkadot', 'chainlink',
  'uniswap', 'aave', 'matic', 'arbitrum',
  'optimism', 'nft',
];

// Slug patterns that reliably indicate crypto markets
const CRYPTO_SLUG_PATTERNS = [
  'btc-', 'eth-', 'sol-', 'xrp-', 'doge-', 'ada-',
  'bitcoin', 'ethereum', 'crypto', 'defi', 'blockchain',
];

function isCryptoMarket(m: any): boolean {
  const q = (m.question || '').toLowerCase();
  const desc = (m.description || '').toLowerCase();
  const slug = (m.slug || '').toLowerCase();
  // Intentionally NOT including tags — the crypto-tagged API endpoint adds "crypto" tag to ALL returned markets
  const combined = q + ' ' + desc;

  // Check question/description for crypto keywords
  if (CRYPTO_KEYWORDS.some(kw => combined.includes(kw))) return true;

  // Check slug for crypto patterns
  if (CRYPTO_SLUG_PATTERNS.some(pat => slug.includes(pat))) return true;

  return false;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Fetch from both crypto-tagged and general endpoints for breadth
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

    // STRICT crypto filter — question/description/slug only
    const cryptoMarkets = unique.filter(isCryptoMarket);

    console.log(`Polymarket: ${unique.length} unique → ${cryptoMarkets.length} crypto after filter`);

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
