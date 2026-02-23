import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Fetch active BTC 5-min markets from Polymarket Gamma API
    const url = new URL('https://gamma-api.polymarket.com/markets');
    url.searchParams.set('closed', 'false');
    url.searchParams.set('limit', '20');
    url.searchParams.set('order', 'endDate');
    url.searchParams.set('ascending', 'true');
    
    const res = await fetch(url.toString());
    if (!res.ok) throw new Error(`Gamma API error: ${res.status}`);
    const allMarkets = await res.json();

    // Filter for Bitcoin 5-minute markets
    const btcMarkets = allMarkets.filter((m: any) => {
      const q = (m.question || '').toLowerCase();
      const desc = (m.description || '').toLowerCase();
      const combined = q + ' ' + desc;
      const isBtc = combined.includes('bitcoin') || combined.includes('btc');
      const is5min = combined.includes('5 min') || combined.includes('5-min') || combined.includes('five min');
      return isBtc && is5min;
    });

    const markets = btcMarkets.map((m: any) => ({
      id: m.id,
      question: m.question,
      slug: m.slug,
      endDate: m.endDate,
      outcomePrices: m.outcomePrices,
      outcomes: m.outcomes,
      volume: m.volume,
      liquidity: m.liquidity,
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
