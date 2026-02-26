import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

interface Candle {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface TradeResult {
  entryTime: number;
  exitTime: number;
  side: "YES" | "NO";
  entryPrice: number;
  exitPrice: number;
  size: number;
  pnl: number;
}

interface StrategyResult {
  id: string;
  name: string;
  emoji: string;
  totalPnl: number;
  winRate: number;
  tradeCount: number;
  maxDrawdown: number;
  sharpeRatio: number;
  avgTrade: number;
  bestTrade: number;
  worstTrade: number;
  equityCurve: { time: number; equity: number }[];
  trades: TradeResult[];
}

const POSITION_SIZE: Record<string, number> = {
  arb_god: 200,
  latency_sniper: 250,
  momentum_moon: 200,
  maker_chad: 300,
};

// Fetch hourly candles from CryptoCompare (no geo-restrictions, up to 2000 per call)
async function fetchCandles(days: number): Promise<Candle[]> {
  const limit = Math.min(days * 24, 2000);
  const url = `https://min-api.cryptocompare.com/data/v2/histohour?fsym=BTC&tsym=USD&limit=${limit}`;
  
  console.log(`Fetching ${limit} hourly candles from CryptoCompare...`);
  const res = await fetch(url);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`CryptoCompare API error: ${res.status} - ${text}`);
  }
  
  const data = await res.json();
  if (data.Response === 'Error') {
    throw new Error(`CryptoCompare error: ${data.Message}`);
  }
  
  const rawCandles = data.Data?.Data || [];
  return rawCandles.map((k: any) => ({
    openTime: k.time * 1000,
    open: k.open,
    high: k.high,
    low: k.low,
    close: k.close,
    volume: k.volumeto, // volume in USD
  }));
}

// Fallback: try Binance if CryptoCompare fails
async function fetchCandlesBinance(days: number): Promise<Candle[]> {
  const allCandles: Candle[] = [];
  const endTime = Date.now();
  const startTime = endTime - days * 24 * 60 * 60 * 1000;
  let currentStart = startTime;

  while (currentStart < endTime) {
    const url = `https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1h&startTime=${currentStart}&endTime=${endTime}&limit=1000`;
    const res = await fetch(url);
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Binance API error: ${res.status} - ${text}`);
    }
    const data = await res.json();
    if (data.length === 0) break;

    for (const k of data) {
      allCandles.push({
        openTime: k[0],
        open: parseFloat(k[1]),
        high: parseFloat(k[2]),
        low: parseFloat(k[3]),
        close: parseFloat(k[4]),
        volume: parseFloat(k[5]),
      });
    }
    currentStart = data[data.length - 1][0] + 1;
    if (currentStart < endTime) await new Promise(r => setTimeout(r, 100));
  }
  return allCandles;
}

async function getCandles(days: number): Promise<Candle[]> {
  try {
    const candles = await fetchCandles(days);
    if (candles.length > 10) return candles;
  } catch (e) {
    console.warn("CryptoCompare failed, trying Binance:", e);
  }
  return fetchCandlesBinance(days);
}

// Strategy 1: Arb God — mean reversion on 5-candle lookback
function runArbGod(candles: Candle[]): TradeResult[] {
  const trades: TradeResult[] = [];
  const lookback = 5;
  const size = POSITION_SIZE.arb_god;
  let position: { entryPrice: number; entryTime: number; side: "YES" | "NO" } | null = null;

  for (let i = lookback; i < candles.length; i++) {
    const avg = candles.slice(i - lookback, i).reduce((s, c) => s + c.close, 0) / lookback;
    const deviation = (candles[i].close - avg) / avg;

    if (!position && deviation < -0.003) {
      position = { entryPrice: candles[i].close, entryTime: candles[i].openTime, side: "YES" };
    } else if (position && deviation > 0.001) {
      const pnlPct = (candles[i].close - position.entryPrice) / position.entryPrice;
      trades.push({
        entryTime: position.entryTime, exitTime: candles[i].openTime,
        side: position.side, entryPrice: position.entryPrice, exitPrice: candles[i].close,
        size, pnl: +(pnlPct * size).toFixed(2),
      });
      position = null;
    }
  }
  return trades;
}

// Strategy 2: Latency Sniper — volume spike + momentum
function runLatencySniper(candles: Candle[]): TradeResult[] {
  const trades: TradeResult[] = [];
  const volLookback = 20;
  const size = POSITION_SIZE.latency_sniper;
  let position: { entryPrice: number; entryTime: number; side: "YES" | "NO" } | null = null;

  for (let i = volLookback; i < candles.length - 1; i++) {
    const avgVol = candles.slice(i - volLookback, i).reduce((s, c) => s + c.volume, 0) / volLookback;
    const volSpike = candles[i].volume > avgVol * 1.5;
    const momentum = candles[i].close > candles[i - 1].close && candles[i - 1].close > candles[i - 2].close;

    if (!position && volSpike && momentum) {
      position = { entryPrice: candles[i].close, entryTime: candles[i].openTime, side: "YES" };
    } else if (position) {
      const holdHours = (candles[i].openTime - position.entryTime) / (60 * 60 * 1000);
      if (holdHours >= 3) {
        const pnlPct = (candles[i].close - position.entryPrice) / position.entryPrice;
        trades.push({
          entryTime: position.entryTime, exitTime: candles[i].openTime,
          side: position.side, entryPrice: position.entryPrice, exitPrice: candles[i].close,
          size, pnl: +(pnlPct * size).toFixed(2),
        });
        position = null;
      }
    }
  }
  return trades;
}

// Strategy 3: Momentum Moon — breakout trading
function runMomentumMoon(candles: Candle[]): TradeResult[] {
  const trades: TradeResult[] = [];
  const lookback = 12;
  const size = POSITION_SIZE.momentum_moon;
  let position: { entryPrice: number; entryTime: number; side: "YES" | "NO"; stopLoss: number } | null = null;

  for (let i = lookback; i < candles.length; i++) {
    const recentHigh = Math.max(...candles.slice(i - lookback, i).map(c => c.high));
    const recentLow = Math.min(...candles.slice(i - lookback, i).map(c => c.low));
    const range = recentHigh - recentLow;

    if (!position && candles[i].close > recentHigh && range > 0) {
      position = { entryPrice: candles[i].close, entryTime: candles[i].openTime, side: "YES", stopLoss: candles[i].close - range * 0.5 };
    } else if (!position && candles[i].close < recentLow && range > 0) {
      position = { entryPrice: candles[i].close, entryTime: candles[i].openTime, side: "NO", stopLoss: candles[i].close + range * 0.5 };
    } else if (position) {
      const holdHours = (candles[i].openTime - position.entryTime) / (60 * 60 * 1000);
      const hitStop = position.side === "YES" ? candles[i].low <= position.stopLoss : candles[i].high >= position.stopLoss;

      if (hitStop || holdHours >= 6) {
        const exitPrice = hitStop ? position.stopLoss : candles[i].close;
        const pnlPct = position.side === "YES"
          ? (exitPrice - position.entryPrice) / position.entryPrice
          : (position.entryPrice - exitPrice) / position.entryPrice;
        trades.push({
          entryTime: position.entryTime, exitTime: candles[i].openTime,
          side: position.side, entryPrice: position.entryPrice, exitPrice,
          size, pnl: +(pnlPct * size).toFixed(2),
        });
        position = null;
      }
    }
  }
  return trades;
}

// Strategy 4: Maker Chad — Bollinger band mean reversion
function runMakerChad(candles: Candle[]): TradeResult[] {
  const trades: TradeResult[] = [];
  const lookback = 20;
  const size = POSITION_SIZE.maker_chad;
  let position: { entryPrice: number; entryTime: number; side: "YES" | "NO" } | null = null;

  for (let i = lookback; i < candles.length; i++) {
    const prices = candles.slice(i - lookback, i).map(c => c.close);
    const mean = prices.reduce((s, p) => s + p, 0) / lookback;
    const stdDev = Math.sqrt(prices.reduce((s, p) => s + (p - mean) ** 2, 0) / lookback);
    const zScore = (candles[i].close - mean) / (stdDev || 1);

    if (!position && zScore < -1.5) {
      position = { entryPrice: candles[i].close, entryTime: candles[i].openTime, side: "YES" };
    } else if (!position && zScore > 1.5) {
      position = { entryPrice: candles[i].close, entryTime: candles[i].openTime, side: "NO" };
    } else if (position) {
      const revertedToMean = Math.abs((candles[i].close - mean) / (stdDev || 1)) < 0.3;
      const holdHours = (candles[i].openTime - position.entryTime) / (60 * 60 * 1000);

      if (revertedToMean || holdHours >= 10) {
        const pnlPct = position.side === "YES"
          ? (candles[i].close - position.entryPrice) / position.entryPrice
          : (position.entryPrice - candles[i].close) / position.entryPrice;
        trades.push({
          entryTime: position.entryTime, exitTime: candles[i].openTime,
          side: position.side, entryPrice: position.entryPrice, exitPrice: candles[i].close,
          size, pnl: +(pnlPct * size).toFixed(2),
        });
        position = null;
      }
    }
  }
  return trades;
}

function calculateStats(trades: TradeResult[], strategyId: string, name: string, emoji: string): StrategyResult {
  if (trades.length === 0) {
    return { id: strategyId, name, emoji, totalPnl: 0, winRate: 0, tradeCount: 0, maxDrawdown: 0, sharpeRatio: 0, avgTrade: 0, bestTrade: 0, worstTrade: 0, equityCurve: [], trades: [] };
  }

  const wins = trades.filter(t => t.pnl > 0).length;
  const pnls = trades.map(t => t.pnl);
  const totalPnl = pnls.reduce((s, p) => s + p, 0);
  const avgPnl = totalPnl / trades.length;
  const stdPnl = Math.sqrt(pnls.reduce((s, p) => s + (p - avgPnl) ** 2, 0) / trades.length);
  const sharpe = stdPnl > 0 ? (avgPnl / stdPnl) * Math.sqrt(252 * 24) : 0; // hourly annualization

  let equity = 0, peak = 0, maxDrawdown = 0;
  const equityCurve: { time: number; equity: number }[] = [];

  for (const t of trades) {
    equity += t.pnl;
    if (equity > peak) peak = equity;
    const dd = peak - equity;
    if (dd > maxDrawdown) maxDrawdown = dd;
    equityCurve.push({ time: t.exitTime, equity: +equity.toFixed(2) });
  }

  const sampled = equityCurve.length > 200
    ? equityCurve.filter((_, i) => i % Math.ceil(equityCurve.length / 200) === 0)
    : equityCurve;

  return {
    id: strategyId, name, emoji,
    totalPnl: +totalPnl.toFixed(2),
    winRate: +((wins / trades.length) * 100).toFixed(1),
    tradeCount: trades.length,
    maxDrawdown: +maxDrawdown.toFixed(2),
    sharpeRatio: +sharpe.toFixed(2),
    avgTrade: +avgPnl.toFixed(2),
    bestTrade: +Math.max(...pnls).toFixed(2),
    worstTrade: +Math.min(...pnls).toFixed(2),
    equityCurve: sampled,
    trades: trades.slice(-50),
  };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { days = 30 } = await req.json().catch(() => ({}));
    const clampedDays = Math.min(Math.max(days, 7), 83); // CryptoCompare max ~2000 hourly candles = 83 days

    console.log(`Fetching ${clampedDays} days of hourly BTC candles...`);
    const candles = await getCandles(clampedDays);
    console.log(`Fetched ${candles.length} candles`);

    if (candles.length < 25) {
      throw new Error(`Insufficient candle data: only ${candles.length} candles received`);
    }

    const results: StrategyResult[] = [
      calculateStats(runArbGod(candles), "arb_god", "Sum<1 Arb God", "⚡"),
      calculateStats(runLatencySniper(candles), "latency_sniper", "Chainlink Latency Sniper", "🎯"),
      calculateStats(runMomentumMoon(candles), "momentum_moon", "Binance Momentum Moon", "🌙"),
      calculateStats(runMakerChad(candles), "maker_chad", "Maker Rebate Chad", "🏦"),
    ];

    return new Response(JSON.stringify({
      strategies: results,
      candleCount: candles.length,
      periodDays: clampedDays,
      startDate: candles[0]?.openTime,
      endDate: candles[candles.length - 1]?.openTime,
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    console.error("Backtest error:", msg);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
