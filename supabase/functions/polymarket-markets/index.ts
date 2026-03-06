import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

// Strict crypto keywords — checked against QUESTION ONLY (descriptions can contain generic crypto text from the API)
const CRYPTO_QUESTION_KEYWORDS = [
  'bitcoin', 'btc', 'ethereum', 'eth ', ' eth?', 'crypto', 'cryptocurrency',
  'solana', ' sol ', 'cardano', ' ada ', 'dogecoin', 'doge',
  'ripple', 'xrp', 'binance', 'coinbase', 'defi',
  'blockchain', 'altcoin', 'stablecoin', 'usdt', 'usdc',
  'satoshi', 'halving', 'hash rate',
  'litecoin', 'polkadot', 'chainlink',
  'uniswap', 'aave', ' matic', 'arbitrum',
  'token', 'mining reward',
];

// Slug patterns that reliably indicate crypto markets
const CRYPTO_SLUG_PATTERNS = [
  'btc-', 'eth-', 'sol-', 'xrp-', 'doge-', 'ada-',
  'bitcoin', 'ethereum', 'crypto', 'defi', 'blockchain',
  'solana', 'chainlink', 'uniswap',
];

function isCryptoMarket(m: any): boolean {
  const q = (' ' + (m.question || '').toLowerCase() + ' ');
  const slug = (m.slug || '').toLowerCase();

  // Check question text for crypto keywords
  if (CRYPTO_QUESTION_KEYWORDS.some(kw => q.includes(kw))) return true;

  // Check slug for crypto patterns
  if (CRYPTO_SLUG_PATTERNS.some(pat => slug.includes(pat))) return true;

  return false;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Only fetch from general endpoint — crypto-tagged endpoint pollutes results
    const url = 'https://gamma-api.polymarket.com/markets?closed=false&limit=200&order=volume&ascending=false';
    
    let allMarkets: any[] = [];
    try {
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          allMarkets = data;
        }
      }
    } catch (_) {}

    // STRICT crypto filter — question + slug only
    const cryptoMarkets = allMarkets.filter(isCryptoMarket);

    console.log(`Polymarket: ${allMarkets.length} total → ${cryptoMarkets.length} crypto after strict filter`);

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
