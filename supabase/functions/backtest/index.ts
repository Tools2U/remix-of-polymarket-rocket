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
  exitReason: "sl" | "tp" | "signal" | "timeout";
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
  avgWin: number;
  avgLoss: number;
  profitFactor: number;
  equityCurve: { time: number; equity: number }[];
  trades: TradeResult[];
}

const POSITION_SIZE: Record<string, number> = {
  arb_god: 400,
  latency_sniper: 500,
  momentum_moon: 400,
  maker_chad: 600,
  rsi_reversal: 450,
};

// ── Data fetching ──

async function fetchCandles(days: number): Promise<Candle[]> {
  const limit = Math.min(days * 24, 2000);
  const url = `https://min-api.cryptocompare.com/data/v2/histohour?fsym=BTC&tsym=USD&limit=${limit}`;
  console.log(`Fetching ${limit} hourly candles from CryptoCompare...`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`CryptoCompare API error: ${res.status}`);
  const data = await res.json();
  if (data.Response === 'Error') throw new Error(`CryptoCompare error: ${data.Message}`);
  return (data.Data?.Data || []).map((k: any) => ({
    openTime: k.time * 1000,
    open: k.open,
    high: k.high,
    low: k.low,
    close: k.close,
    volume: k.volumeto,
  }));
}

async function fetchCandlesBinance(days: number): Promise<Candle[]> {
  const allCandles: Candle[] = [];
  const endTime = Date.now();
  const startTime = endTime - days * 24 * 60 * 60 * 1000;
  let currentStart = startTime;
  while (currentStart < endTime) {
    const url = `https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1h&startTime=${currentStart}&endTime=${endTime}&limit=1000`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Binance API error: ${res.status}`);
    const data = await res.json();
    if (data.length === 0) break;
    for (const k of data) {
      allCandles.push({ openTime: k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] });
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

// ── Helper ──
function calcPnl(side: "YES" | "NO", entry: number, exit: number, size: number): number {
  const pct = side === "YES" ? (exit - entry) / entry : (entry - exit) / entry;
  return +(pct * size).toFixed(2);
}

// ── Strategy 1: Arb God (bidirectional mean reversion) ──
function runArbGod(candles: Candle[]): TradeResult[] {
  const trades: TradeResult[] = [];
  const lookback = 5;
  const size = POSITION_SIZE.arb_god;
  let pos: { entry: number; time: number; side: "YES" | "NO"; sl: number; tp: number; age: number } | null = null;

  for (let i = lookback; i < candles.length; i++) {
    const avg = candles.slice(i - lookback, i).reduce((s, c) => s + c.close, 0) / lookback;
    const deviation = (candles[i].close - avg) / avg;

    if (!pos && deviation < -0.0025) {
      const entry = candles[i].close;
      pos = { entry, time: candles[i].openTime, side: "YES", sl: entry * 0.9955, tp: entry * 1.0035, age: 0 };
    } else if (!pos && deviation > 0.0025) {
      const entry = candles[i].close;
      pos = { entry, time: candles[i].openTime, side: "NO", sl: entry * 1.0045, tp: entry * 0.9965, age: 0 };
    } else if (pos) {
      pos.age++;
      const price = candles[i].close;
      let exitReason: TradeResult["exitReason"] | null = null;
      let exitPrice = price;

      if (pos.side === "YES") {
        if (candles[i].low <= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
        else if (candles[i].high >= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      } else {
        if (candles[i].high >= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
        else if (candles[i].low <= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      }
      if (!exitReason && Math.abs(deviation) < 0.0005) exitReason = "signal";
      if (!exitReason && pos.age >= 8) exitReason = "timeout";

      if (exitReason) {
        trades.push({
          entryTime: pos.time, exitTime: candles[i].openTime,
          side: pos.side, entryPrice: pos.entry, exitPrice,
          size, pnl: calcPnl(pos.side, pos.entry, exitPrice, size), exitReason,
        });
        pos = null;
      }
    }
  }
  return trades;
}

// ── Strategy 2: Latency Sniper (long-only momentum) ──
function runLatencySniper(candles: Candle[]): TradeResult[] {
  const trades: TradeResult[] = [];
  const volLookback = 20;
  const size = POSITION_SIZE.latency_sniper;
  let pos: { entry: number; time: number; sl: number; tp: number; age: number } | null = null;

  for (let i = volLookback; i < candles.length; i++) {
    const avgVol = candles.slice(i - volLookback, i).reduce((s, c) => s + c.volume, 0) / volLookback;
    const volSpike = candles[i].volume > avgVol * 1.4;
    const momentum = candles[i].close > candles[i - 1].close && candles[i - 1].close > candles[i - 2].close;

    if (!pos && volSpike && momentum) {
      const entry = candles[i].close;
      pos = { entry, time: candles[i].openTime, sl: entry * 0.997, tp: entry * 1.005, age: 0 };
    } else if (pos) {
      pos.age++;
      let exitReason: TradeResult["exitReason"] | null = null;
      let exitPrice = candles[i].close;

      if (candles[i].low <= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
      else if (candles[i].high >= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      else if (pos.age >= 5) { exitReason = "timeout"; }

      if (exitReason) {
        trades.push({
          entryTime: pos.time, exitTime: candles[i].openTime,
          side: "YES", entryPrice: pos.entry, exitPrice,
          size, pnl: calcPnl("YES", pos.entry, exitPrice, size), exitReason,
        });
        pos = null;
      }
    }
  }
  return trades;
}

// ── Strategy 3: Momentum Moon (bidirectional breakout) ──
function runMomentumMoon(candles: Candle[]): TradeResult[] {
  const trades: TradeResult[] = [];
  const lookback = 12;
  const size = POSITION_SIZE.momentum_moon;
  let pos: { entry: number; time: number; side: "YES" | "NO"; sl: number; tp: number; age: number } | null = null;

  for (let i = lookback; i < candles.length; i++) {
    const recentHigh = Math.max(...candles.slice(i - lookback, i).map(c => c.high));
    const recentLow = Math.min(...candles.slice(i - lookback, i).map(c => c.low));
    const range = recentHigh - recentLow;
    if (range <= 0) continue;

    if (!pos && candles[i].close > recentHigh) {
      const entry = candles[i].close;
      pos = { entry, time: candles[i].openTime, side: "YES", sl: entry - range * 0.5, tp: entry + range * 1.2, age: 0 };
    } else if (!pos && candles[i].close < recentLow) {
      const entry = candles[i].close;
      pos = { entry, time: candles[i].openTime, side: "NO", sl: entry + range * 0.5, tp: entry - range * 1.2, age: 0 };
    } else if (pos) {
      pos.age++;
      let exitReason: TradeResult["exitReason"] | null = null;
      let exitPrice = candles[i].close;

      if (pos.side === "YES") {
        if (candles[i].low <= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
        else if (candles[i].high >= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      } else {
        if (candles[i].high >= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
        else if (candles[i].low <= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      }
      if (!exitReason && pos.age >= 6) exitReason = "timeout";

      if (exitReason) {
        trades.push({
          entryTime: pos.time, exitTime: candles[i].openTime,
          side: pos.side, entryPrice: pos.entry, exitPrice,
          size, pnl: calcPnl(pos.side, pos.entry, exitPrice, size), exitReason,
        });
        pos = null;
      }
    }
  }
  return trades;
}

// ── Strategy 4: Maker Chad (bidirectional Bollinger reversion) ──
function runMakerChad(candles: Candle[]): TradeResult[] {
  const trades: TradeResult[] = [];
  const lookback = 20;
  const size = POSITION_SIZE.maker_chad;
  let pos: { entry: number; time: number; side: "YES" | "NO"; sl: number; tp: number; age: number } | null = null;

  for (let i = lookback; i < candles.length; i++) {
    const prices = candles.slice(i - lookback, i).map(c => c.close);
    const mean = prices.reduce((s, p) => s + p, 0) / lookback;
    const stdDev = Math.sqrt(prices.reduce((s, p) => s + (p - mean) ** 2, 0) / lookback);
    const zScore = (candles[i].close - mean) / (stdDev || 1);

    if (!pos && zScore < -1.3) {
      const entry = candles[i].close;
      pos = { entry, time: candles[i].openTime, side: "YES", sl: entry - stdDev * 1.0, tp: mean, age: 0 };
    } else if (!pos && zScore > 1.3) {
      const entry = candles[i].close;
      pos = { entry, time: candles[i].openTime, side: "NO", sl: entry + stdDev * 1.0, tp: mean, age: 0 };
    } else if (pos) {
      pos.age++;
      let exitReason: TradeResult["exitReason"] | null = null;
      let exitPrice = candles[i].close;

      if (pos.side === "YES") {
        if (candles[i].low <= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
        else if (candles[i].high >= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      } else {
        if (candles[i].high >= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
        else if (candles[i].low <= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      }
      if (!exitReason && Math.abs(zScore) < 0.3) exitReason = "signal";
      if (!exitReason && pos.age >= 10) exitReason = "timeout";

      if (exitReason) {
        trades.push({
          entryTime: pos.time, exitTime: candles[i].openTime,
          side: pos.side, entryPrice: pos.entry, exitPrice,
          size, pnl: calcPnl(pos.side, pos.entry, exitPrice, size), exitReason,
        });
        pos = null;
      }
    }
  }
  return trades;
}

// ── Strategy 5: RSI Mean Reverter (bidirectional RSI + ATR) ──
function runRsiReversal(candles: Candle[]): TradeResult[] {
  const trades: TradeResult[] = [];
  const rsiPeriod = 14;
  const atrPeriod = 10;
  const size = POSITION_SIZE.rsi_reversal;
  let pos: { entry: number; time: number; side: "YES" | "NO"; sl: number; tp: number; age: number } | null = null;

  const minIdx = Math.max(rsiPeriod + 1, atrPeriod + 1);
  for (let i = minIdx; i < candles.length; i++) {
    // RSI calculation (exactly rsiPeriod changes)
    let avgGain = 0, avgLoss = 0;
    for (let j = i - rsiPeriod + 1; j <= i; j++) {
      const change = candles[j].close - candles[j - 1].close;
      if (change > 0) avgGain += change; else avgLoss += Math.abs(change);
    }
    avgGain /= rsiPeriod;
    avgLoss /= rsiPeriod;
    const rs = avgLoss > 0 ? avgGain / avgLoss : 100;
    const rsi = 100 - (100 / (1 + rs));

    // True Range ATR
    let atrSum = 0;
    for (let j = i - atrPeriod + 1; j <= i; j++) {
      const tr = Math.max(
        candles[j].high - candles[j].low,
        Math.abs(candles[j].high - candles[j - 1].close),
        Math.abs(candles[j].low - candles[j - 1].close),
      );
      atrSum += tr;
    }
    const atr = atrSum / atrPeriod;

    if (!pos && rsi < 25) {
      const entry = candles[i].close;
      pos = { entry, time: candles[i].openTime, side: "YES", sl: entry - atr * 1.5, tp: entry + atr * 2.5, age: 0 };
    } else if (!pos && rsi > 75) {
      const entry = candles[i].close;
      pos = { entry, time: candles[i].openTime, side: "NO", sl: entry + atr * 1.5, tp: entry - atr * 2.5, age: 0 };
    } else if (pos) {
      pos.age++;
      let exitReason: TradeResult["exitReason"] | null = null;
      let exitPrice = candles[i].close;

      if (pos.side === "YES") {
        if (candles[i].low <= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
        else if (candles[i].high >= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      } else {
        if (candles[i].high >= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
        else if (candles[i].low <= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      }
      if (!exitReason && rsi > 40 && rsi < 60) exitReason = "signal";
      if (!exitReason && pos.age >= 12) exitReason = "timeout";

      if (exitReason) {
        trades.push({
          entryTime: pos.time, exitTime: candles[i].openTime,
          side: pos.side, entryPrice: pos.entry, exitPrice,
          size, pnl: calcPnl(pos.side, pos.entry, exitPrice, size), exitReason,
        });
        pos = null;
      }
    }
  }
  return trades;
}

// ── Stats ──

function calculateStats(trades: TradeResult[], strategyId: string, name: string, emoji: string): StrategyResult {
  if (trades.length === 0) {
    return { id: strategyId, name, emoji, totalPnl: 0, winRate: 0, tradeCount: 0, maxDrawdown: 0, sharpeRatio: 0, avgTrade: 0, bestTrade: 0, worstTrade: 0, avgWin: 0, avgLoss: 0, profitFactor: 0, equityCurve: [], trades: [] };
  }

  const wins = trades.filter(t => t.pnl > 0);
  const losses = trades.filter(t => t.pnl <= 0);
  const pnls = trades.map(t => t.pnl);
  const totalPnl = pnls.reduce((s, p) => s + p, 0);
  const avgPnl = totalPnl / trades.length;
  const stdPnl = Math.sqrt(pnls.reduce((s, p) => s + (p - avgPnl) ** 2, 0) / trades.length);
  const sharpe = stdPnl > 0 ? (avgPnl / stdPnl) * Math.sqrt(252 * 24) : 0;

  const grossWins = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLosses = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const profitFactor = grossLosses > 0 ? +(grossWins / grossLosses).toFixed(2) : grossWins > 0 ? 999 : 0;
  const avgWin = wins.length > 0 ? +(grossWins / wins.length).toFixed(2) : 0;
  const avgLoss = losses.length > 0 ? +(grossLosses / losses.length * -1).toFixed(2) : 0;

  let equity = 0, peak = 0, maxDrawdown = 0;
  const equityCurve: { time: number; equity: number }[] = [];
  for (const t of trades) {
    equity += t.pnl;
    if (equity > peak) peak = equity;
    const dd = peak - equity;
    if (dd > maxDrawdown) maxDrawdown = dd;
    equityCurve.push({ time: t.exitTime, equity: +equity.toFixed(2) });
  }

  const sampled = equityCurve.length > 500
    ? equityCurve.filter((_, i) => i % Math.ceil(equityCurve.length / 500) === 0)
    : equityCurve;

  return {
    id: strategyId, name, emoji,
    totalPnl: +totalPnl.toFixed(2),
    winRate: +((wins.length / trades.length) * 100).toFixed(1),
    tradeCount: trades.length,
    maxDrawdown: +maxDrawdown.toFixed(2),
    sharpeRatio: +sharpe.toFixed(2),
    avgTrade: +avgPnl.toFixed(2),
    bestTrade: +Math.max(...pnls).toFixed(2),
    worstTrade: +Math.min(...pnls).toFixed(2),
    avgWin,
    avgLoss,
    profitFactor,
    equityCurve: sampled,
    trades,
  };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { days = 30 } = await req.json().catch(() => ({}));
    const clampedDays = Math.min(Math.max(days, 7), 83);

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
      calculateStats(runRsiReversal(candles), "rsi_reversal", "RSI Mean Reverter", "🔄"),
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
