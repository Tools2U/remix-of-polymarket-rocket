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
  vwap_reclaim: 500,
  ema_crossover: 550,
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

// ── Helpers ──
function calcPnl(side: "YES" | "NO", entry: number, exit: number, size: number): number {
  const pct = side === "YES" ? (exit - entry) / entry : (entry - exit) / entry;
  return +(pct * size).toFixed(2);
}

function sma(closes: number[], period: number, endIdx: number): number {
  let sum = 0;
  for (let i = endIdx - period + 1; i <= endIdx; i++) sum += closes[i];
  return sum / period;
}

function atrCandles(candles: Candle[], endIdx: number, period: number): number {
  let sum = 0;
  for (let j = endIdx - period + 1; j <= endIdx; j++) {
    const tr = Math.max(
      candles[j].high - candles[j].low,
      Math.abs(candles[j].high - candles[j - 1].close),
      Math.abs(candles[j].low - candles[j - 1].close),
    );
    sum += tr;
  }
  return sum / period;
}

// ── Strategy 1: Arb God (mean reversion, 1:2.5 R:R, volatility gate) ──
function runArbGod(candles: Candle[]): TradeResult[] {
  const trades: TradeResult[] = [];
  const lookback = 8;
  const size = POSITION_SIZE.arb_god;
  let pos: { entry: number; time: number; side: "YES" | "NO"; sl: number; tp: number; age: number } | null = null;
  const closes = candles.map(c => c.close); // Pre-compute once

  for (let i = lookback; i < candles.length; i++) {
    const avg = sma(closes, lookback, i);
    const current = candles[i].close;
    const deviation = (current - avg) / avg;

    // Volatility gate
    const recentATR = atrCandles(candles, i, Math.min(lookback, i));
    if (recentATR / current > 0.008) continue;

    const risk = current * 0.002;
    const reward = risk * 2.5;

    if (!pos && deviation < -0.0004) {
      pos = { entry: current, time: candles[i].openTime, side: "YES", sl: current - risk, tp: current + reward, age: 0 };
    } else if (!pos && deviation > 0.0004) {
      pos = { entry: current, time: candles[i].openTime, side: "NO", sl: current + risk, tp: current - reward, age: 0 };
    } else if (pos) {
      pos.age++;
      let exitReason: TradeResult["exitReason"] | null = null;
      let exitPrice = current;

      if (pos.side === "YES") {
        if (candles[i].low <= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
        else if (candles[i].high >= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      } else {
        if (candles[i].high >= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
        else if (candles[i].low <= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      }
      if (!exitReason && pos.age >= 8) exitReason = "timeout";

      if (exitReason) {
        trades.push({ entryTime: pos.time, exitTime: candles[i].openTime, side: pos.side, entryPrice: pos.entry, exitPrice, size, pnl: calcPnl(pos.side, pos.entry, exitPrice, size), exitReason });
        pos = null;
      }
    }
  }
  return trades;
}

// ── Strategy 2: Latency Sniper (momentum + acceleration, 1:2 R:R) ──
function runLatencySniper(candles: Candle[]): TradeResult[] {
  const trades: TradeResult[] = [];
  const size = POSITION_SIZE.latency_sniper;
  let pos: { entry: number; time: number; sl: number; tp: number; age: number } | null = null;

  for (let i = 5; i < candles.length; i++) {
    const c = candles;
    const momentum = c[i].close > c[i-1].close && c[i-1].close > c[i-2].close && c[i-2].close > c[i-3].close;
    const accel = (c[i].close - c[i-1].close) > (c[i-1].close - c[i-2].close);
    const move = (c[i].close - c[i-3].close) / c[i-3].close;

    if (!pos && momentum && accel && move > 0.003) {
      const entry = c[i].close;
      const risk = entry * 0.003;
      pos = { entry, time: c[i].openTime, sl: entry - risk, tp: entry + risk * 2, age: 0 };
    } else if (pos) {
      pos.age++;
      let exitReason: TradeResult["exitReason"] | null = null;
      let exitPrice = c[i].close;

      if (c[i].low <= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
      else if (c[i].high >= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      else if (pos.age >= 5) exitReason = "timeout";

      if (exitReason) {
        trades.push({ entryTime: pos.time, exitTime: c[i].openTime, side: "YES", entryPrice: pos.entry, exitPrice, size, pnl: calcPnl("YES", pos.entry, exitPrice, size), exitReason });
        pos = null;
      }
    }
  }
  return trades;
}

// ── Strategy 3: Momentum Moon (channel breakout, 1:2 R:R) ──
function runMomentumMoon(candles: Candle[]): TradeResult[] {
  const trades: TradeResult[] = [];
  const lookback = 15;
  const size = POSITION_SIZE.momentum_moon;
  let pos: { entry: number; time: number; side: "YES" | "NO"; sl: number; tp: number; age: number } | null = null;

  for (let i = lookback; i < candles.length; i++) {
    const recentHigh = Math.max(...candles.slice(i - lookback, i).map(c => c.high));
    const recentLow = Math.min(...candles.slice(i - lookback, i).map(c => c.low));
    const range = recentHigh - recentLow;
    const current = candles[i].close;
    if (range <= 0 || range / current < 0.001) continue;

    const risk = range * 0.4;
    const reward = range * 0.9;

    if (!pos && current > recentHigh) {
      pos = { entry: current, time: candles[i].openTime, side: "YES", sl: current - risk, tp: current + reward, age: 0 };
    } else if (!pos && current < recentLow) {
      pos = { entry: current, time: candles[i].openTime, side: "NO", sl: current + risk, tp: current - reward, age: 0 };
    } else if (pos) {
      pos.age++;
      let exitReason: TradeResult["exitReason"] | null = null;
      let exitPrice = current;

      if (pos.side === "YES") {
        if (candles[i].low <= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
        else if (candles[i].high >= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      } else {
        if (candles[i].high >= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
        else if (candles[i].low <= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      }
      if (!exitReason && pos.age >= 6) exitReason = "timeout";

      if (exitReason) {
        trades.push({ entryTime: pos.time, exitTime: candles[i].openTime, side: pos.side, entryPrice: pos.entry, exitPrice, size, pnl: calcPnl(pos.side, pos.entry, exitPrice, size), exitReason });
        pos = null;
      }
    }
  }
  return trades;
}

// ── Strategy 4: Maker Chad (Bollinger Z>2.0 reversion) ──
function runMakerChad(candles: Candle[]): TradeResult[] {
  const trades: TradeResult[] = [];
  const lookback = 20;
  const size = POSITION_SIZE.maker_chad;
  let pos: { entry: number; time: number; side: "YES" | "NO"; sl: number; tp: number; age: number } | null = null;

  for (let i = lookback; i < candles.length; i++) {
    const prices = candles.slice(i - lookback, i).map(c => c.close);
    const mean = prices.reduce((s, p) => s + p, 0) / lookback;
    const stdDev = Math.sqrt(prices.reduce((s, p) => s + (p - mean) ** 2, 0) / lookback);
    const current = candles[i].close;
    const zScore = (current - mean) / (stdDev || 1);

    if (!pos && zScore < -2.0) {
      const risk = stdDev * 0.6;
      const target = mean - stdDev * 0.3;
      pos = { entry: current, time: candles[i].openTime, side: "YES", sl: current - risk, tp: target, age: 0 };
    } else if (!pos && zScore > 2.0) {
      const risk = stdDev * 0.6;
      const target = mean + stdDev * 0.3;
      pos = { entry: current, time: candles[i].openTime, side: "NO", sl: current + risk, tp: target, age: 0 };
    } else if (pos) {
      pos.age++;
      let exitReason: TradeResult["exitReason"] | null = null;
      let exitPrice = current;

      if (pos.side === "YES") {
        if (candles[i].low <= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
        else if (candles[i].high >= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      } else {
        if (candles[i].high >= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
        else if (candles[i].low <= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      }
      if (!exitReason && pos.age >= 10) exitReason = "timeout";

      if (exitReason) {
        trades.push({ entryTime: pos.time, exitTime: candles[i].openTime, side: pos.side, entryPrice: pos.entry, exitPrice, size, pnl: calcPnl(pos.side, pos.entry, exitPrice, size), exitReason });
        pos = null;
      }
    }
  }
  return trades;
}

// ── Strategy 5: RSI Mean Reverter (extreme RSI + ATR, 1:2 R:R) ──
function runRsiReversal(candles: Candle[]): TradeResult[] {
  const trades: TradeResult[] = [];
  const rsiPeriod = 14;
  const atrPeriod = 10;
  const size = POSITION_SIZE.rsi_reversal;
  let pos: { entry: number; time: number; side: "YES" | "NO"; sl: number; tp: number; age: number } | null = null;

  const minIdx = Math.max(rsiPeriod + 1, atrPeriod + 1);
  for (let i = minIdx; i < candles.length; i++) {
    let avgGain = 0, avgLoss = 0;
    for (let j = i - rsiPeriod + 1; j <= i; j++) {
      const change = candles[j].close - candles[j - 1].close;
      if (change > 0) avgGain += change; else avgLoss += Math.abs(change);
    }
    avgGain /= rsiPeriod;
    avgLoss /= rsiPeriod;
    const rs = avgLoss > 0 ? avgGain / avgLoss : 100;
    const rsi = 100 - (100 / (1 + rs));
    const atr = atrCandles(candles, i, atrPeriod);
    const current = candles[i].close;

    if (!pos && rsi < 20) {
      pos = { entry: current, time: candles[i].openTime, side: "YES", sl: current - atr * 1.2, tp: current + atr * 2.4, age: 0 };
    } else if (!pos && rsi > 80) {
      pos = { entry: current, time: candles[i].openTime, side: "NO", sl: current + atr * 1.2, tp: current - atr * 2.4, age: 0 };
    } else if (pos) {
      pos.age++;
      let exitReason: TradeResult["exitReason"] | null = null;
      let exitPrice = current;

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
        trades.push({ entryTime: pos.time, exitTime: candles[i].openTime, side: pos.side, entryPrice: pos.entry, exitPrice, size, pnl: calcPnl(pos.side, pos.entry, exitPrice, size), exitReason });
        pos = null;
      }
    }
  }
  return trades;
}

// ── Strategy 6: VWAP Reclaim (buy/sell reclaim of 20-SMA, 1:2.2 R:R) ──
function runVwapReclaim(candles: Candle[]): TradeResult[] {
  const trades: TradeResult[] = [];
  const vwapPeriod = 20;
  const size = POSITION_SIZE.vwap_reclaim;
  let pos: { entry: number; time: number; side: "YES" | "NO"; sl: number; tp: number; age: number } | null = null;
  const closes = candles.map(c => c.close); // Pre-compute once

  for (let i = vwapPeriod + 1; i < candles.length; i++) {
    const vwap = sma(closes, vwapPeriod, i);
    const prevClose = candles[i - 1].close;
    const current = candles[i].close;
    const atr = atrCandles(candles, i, 10);

    if (!pos && prevClose < vwap && current >= vwap && current > candles[i - 2].close) {
      pos = { entry: current, time: candles[i].openTime, side: "YES", sl: current - atr * 1.0, tp: current + atr * 2.2, age: 0 };
    } else if (!pos && prevClose > vwap && current <= vwap && current < candles[i - 2].close) {
      pos = { entry: current, time: candles[i].openTime, side: "NO", sl: current + atr * 1.0, tp: current - atr * 2.2, age: 0 };
    } else if (pos) {
      pos.age++;
      let exitReason: TradeResult["exitReason"] | null = null;
      let exitPrice = current;

      if (pos.side === "YES") {
        if (candles[i].low <= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
        else if (candles[i].high >= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      } else {
        if (candles[i].high >= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
        else if (candles[i].low <= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      }
      if (!exitReason && pos.age >= 10) exitReason = "timeout";

      if (exitReason) {
        trades.push({ entryTime: pos.time, exitTime: candles[i].openTime, side: pos.side, entryPrice: pos.entry, exitPrice, size, pnl: calcPnl(pos.side, pos.entry, exitPrice, size), exitReason });
        pos = null;
      }
    }
  }
  return trades;
}

// ── Strategy 7: EMA Crossover (8/21 EMA cross, 1:2 R:R) ──
function runEmaCrossover(candles: Candle[]): TradeResult[] {
  const trades: TradeResult[] = [];
  const size = POSITION_SIZE.ema_crossover;
  let pos: { entry: number; time: number; side: "YES" | "NO"; sl: number; tp: number; age: number } | null = null;

  // Precompute EMAs
  const closes = candles.map(c => c.close);
  const ema8: number[] = [closes[0]];
  const ema21: number[] = [closes[0]];
  const k8 = 2 / 9, k21 = 2 / 22;
  for (let i = 1; i < closes.length; i++) {
    ema8.push(closes[i] * k8 + ema8[i - 1] * (1 - k8));
    ema21.push(closes[i] * k21 + ema21[i - 1] * (1 - k21));
  }

  for (let i = 22; i < candles.length; i++) {
    const current = candles[i].close;
    const atr = atrCandles(candles, i, 10);
    const bullCross = ema8[i - 1] <= ema21[i - 1] && ema8[i] > ema21[i];
    const bearCross = ema8[i - 1] >= ema21[i - 1] && ema8[i] < ema21[i];

    if (!pos && bullCross && current > ema8[i]) {
      pos = { entry: current, time: candles[i].openTime, side: "YES", sl: current - atr * 1.5, tp: current + atr * 3.0, age: 0 };
    } else if (!pos && bearCross && current < ema8[i]) {
      pos = { entry: current, time: candles[i].openTime, side: "NO", sl: current + atr * 1.5, tp: current - atr * 3.0, age: 0 };
    } else if (pos) {
      pos.age++;
      let exitReason: TradeResult["exitReason"] | null = null;
      let exitPrice = current;

      if (pos.side === "YES") {
        if (candles[i].low <= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
        else if (candles[i].high >= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      } else {
        if (candles[i].high >= pos.sl) { exitReason = "sl"; exitPrice = pos.sl; }
        else if (candles[i].low <= pos.tp) { exitReason = "tp"; exitPrice = pos.tp; }
      }
      if (!exitReason && pos.age >= 18) exitReason = "timeout";

      if (exitReason) {
        trades.push({ entryTime: pos.time, exitTime: candles[i].openTime, side: pos.side, entryPrice: pos.entry, exitPrice, size, pnl: calcPnl(pos.side, pos.entry, exitPrice, size), exitReason });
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
      calculateStats(runVwapReclaim(candles), "vwap_reclaim", "VWAP Reclaim Alpha", "📊"),
      calculateStats(runEmaCrossover(candles), "ema_crossover", "EMA Trend Surfer", "🏄"),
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
