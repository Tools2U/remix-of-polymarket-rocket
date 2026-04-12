import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      return new Response(JSON.stringify({ error: "LOVABLE_API_KEY not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { prices, strategy } = await req.json();

    if (!prices || !Array.isArray(prices) || prices.length < 10) {
      return new Response(JSON.stringify({ signal: "HOLD", confidence: 0 }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Take last 50 prices, compute key metrics for the prompt
    const recent = prices.slice(-50);
    const current = recent[recent.length - 1];
    const pct5 = ((current - recent[Math.max(0, recent.length - 6)]) / recent[Math.max(0, recent.length - 6)] * 100).toFixed(4);
    const pct10 = ((current - recent[Math.max(0, recent.length - 11)]) / recent[Math.max(0, recent.length - 11)] * 100).toFixed(4);
    const high = Math.max(...recent);
    const low = Math.min(...recent);
    const avg = recent.reduce((s, p) => s + p, 0) / recent.length;
    const posFromHigh = ((current - high) / high * 100).toFixed(4);
    const posFromLow = ((current - low) / low * 100).toFixed(4);

    // Compute simple momentum and volatility
    const changes = [];
    for (let i = 1; i < recent.length; i++) {
      changes.push(((recent[i] - recent[i-1]) / recent[i-1] * 100));
    }
    const avgChange = (changes.reduce((s, c) => s + c, 0) / changes.length).toFixed(6);
    const volatility = Math.sqrt(changes.reduce((s, c) => s + (c - Number(avgChange)) ** 2, 0) / changes.length).toFixed(6);
    const upBars = changes.filter(c => c > 0).length;
    const downBars = changes.filter(c => c < 0).length;

    const systemPrompt = `You are a quantitative trading analyst specializing in BTC/USDT micro-structure analysis. You analyze real-time tick data to predict short-term (5-20 minute) price direction.

Your job: Given recent price metrics, output a trading signal. Be CONSERVATIVE — only signal BUY or SELL when you have high conviction. Default to HOLD.

Key principles from Kronos research:
- K-line patterns encode hierarchical market structure
- Mean-reversion dominates in low-volatility regimes
- Momentum persists in high-volatility breakouts
- Volume-price divergences signal reversals
- Multi-timeframe confirmation increases accuracy

You must respond with EXACTLY one JSON object with fields:
- "signal": "BUY" | "SELL" | "HOLD"
- "confidence": number 0-100
- "reason": short string`;

    const userPrompt = `BTC/USDT Real-Time Analysis:
Current Price: $${current.toFixed(2)}
5-bar change: ${pct5}%
10-bar change: ${pct10}%
Session High: $${high.toFixed(2)} (${posFromHigh}% from high)
Session Low: $${low.toFixed(2)} (${posFromLow}% from low)
Average: $${avg.toFixed(2)}
Avg bar change: ${avgChange}%
Volatility (σ): ${volatility}%
Up bars: ${upBars}/${recent.length - 1}
Down bars: ${downBars}/${recent.length - 1}
Strategy context: ${strategy || "general"}

Analyze and provide your signal:`;

    // Use AbortController for 15s timeout to prevent edge function timeout
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    let response: Response;
    try {
      response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${LOVABLE_API_KEY}`,
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: "google/gemini-2.5-flash-lite",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          tools: [{
            type: "function",
            function: {
              name: "trading_signal",
              description: "Output a trading signal based on analysis",
              parameters: {
                type: "object",
                properties: {
                  signal: { type: "string", enum: ["BUY", "SELL", "HOLD"] },
                  confidence: { type: "number", minimum: 0, maximum: 100 },
                  reason: { type: "string" },
                },
                required: ["signal", "confidence", "reason"],
                additionalProperties: false,
              },
            },
          }],
          tool_choice: { type: "function", function: { name: "trading_signal" } },
        }),
      });
    } catch (e) {
      clearTimeout(timeout);
      console.error("AI fetch aborted or failed:", e);
      return new Response(JSON.stringify({ signal: "HOLD", confidence: 0, reason: "Timeout" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    clearTimeout(timeout);

    if (!response.ok) {
      const errText = await response.text();
      console.error("AI gateway error:", response.status, errText);
      // Fallback: return HOLD so trades can still happen without AI blocking
      return new Response(JSON.stringify({ signal: "HOLD", confidence: 0, reason: "AI unavailable" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await response.json();
    
    // Extract from tool call
    const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];
    if (toolCall?.function?.arguments) {
      const result = JSON.parse(toolCall.function.arguments);
      return new Response(JSON.stringify(result), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Fallback: try to parse from content
    const content = data.choices?.[0]?.message?.content || "";
    try {
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return new Response(JSON.stringify(parsed), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    } catch {}

    return new Response(JSON.stringify({ signal: "HOLD", confidence: 0, reason: "Parse error" }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("ai-predict error:", err);
    return new Response(JSON.stringify({ signal: "HOLD", confidence: 0, reason: "Error" }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
