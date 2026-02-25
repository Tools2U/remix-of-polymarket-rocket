import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Fetch broader set of markets from Polymarket Gamma API
    // Try multiple search strategies to find crypto/BTC markets
    const searches = [
      'https://gamma-api.polymarket.com/markets?closed=false&limit=50&order=volume&ascending=false&tag=crypto',
      'https://gamma-api.polymarket.com/markets?closed=false&limit=50&order=volume&ascending=false',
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

    // Filter for Bitcoin/crypto related markets
    const btcMarkets = unique.filter((m: any) => {
      const q = (m.question || '').toLowerCase();
      const desc = (m.description || '').toLowerCase();
      const combined = q + ' ' + desc;
      return (
        combined.includes('bitcoin') ||
        combined.includes('btc') ||
        combined.includes('crypto') ||
        combined.includes('ethereum') ||
        combined.includes('eth')
      );
    });

    // If no crypto markets found, return top markets by volume for visibility
    const finalMarkets = btcMarkets.length > 0 ? btcMarkets : unique.slice(0, 10);

    const markets = finalMarkets.map((m: any) => ({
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
