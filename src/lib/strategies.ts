// ── Pure strategy signal functions ──
// Each returns { action, sl, tp } based on a price history array.
// All use deterministic technical analysis — no randomness.

export type SignalResult = { action: "BUY" | "SELL" | null; sl: number; tp: number };

// ── Helpers ──
function sma(prices: number[], period: number): number {
  if (prices.length < period) return prices[prices.length - 1] || 0;
  const slice = prices.slice(-period);
  return slice.reduce((s, p) => s + p, 0) / slice.length;
}

function ema(prices: number[], period: number): number {
  const k = 2 / (period + 1);
  let e = prices[0];
  for (let i = 1; i < prices.length; i++) {
    e = prices[i] * k + e * (1 - k);
  }
  return e;
}

function atr(prices: number[], period: number): number {
  if (prices.length < period + 1) return 0;
  const slice = prices.slice(-(period + 1));
  let sum = 0;
  for (let i = 1; i < slice.length; i++) {
    sum += Math.abs(slice[i] - slice[i - 1]);
  }
  return sum / period;
}

function rsi(prices: number[], period: number): number {
  if (prices.length < period + 1) return 50; // Neutral if insufficient data
  const slice = prices.slice(-(period + 1));
  let avgGain = 0, avgLoss = 0;
  for (let i = 1; i < slice.length; i++) {
    const change = slice[i] - slice[i - 1];
    if (change > 0) avgGain += change;
    else avgLoss += Math.abs(change);
  }
  avgGain /= period;
  avgLoss /= period;
  const rs = avgLoss > 0 ? avgGain / avgLoss : 100;
  return 100 - (100 / (1 + rs));
}

// ── Strategy 1: Arb God — Mean reversion with volatility gate & 1:2.5 R:R ──
export function arbGodSignal(prices: number[]): SignalResult {
  if (prices.length < 12) return { action: null, sl: 0, tp: 0 };
  const avg = sma(prices, 8);
  const current = prices[prices.length - 1];
  const deviation = (current - avg) / avg;

  // Volatility gate: only trade when recent volatility is moderate (not chaotic)
  const recentATR = atr(prices, 8);
  const atrPct = recentATR / current;
  if (atrPct > 0.008) return { action: null, sl: 0, tp: 0 }; // Too volatile, skip

  const risk = current * 0.002;  // 0.2% risk
  const reward = risk * 2.5;     // 1:2.5 R:R

  if (deviation < -0.0004) {
    return { action: "BUY", sl: current - risk, tp: current + reward };
  }
  if (deviation > 0.0004) {
    return { action: "SELL", sl: current + risk, tp: current - reward };
  }
  return { action: null, sl: 0, tp: 0 };
}

// ── Strategy 2: Latency Sniper — Momentum burst with acceleration + 1:2 R:R ──
export function latencySniperSignal(prices: number[]): SignalResult {
  if (prices.length < 12) return { action: null, sl: 0, tp: 0 };
  const current = prices[prices.length - 1];
  const p2 = prices[prices.length - 2];
  const p3 = prices[prices.length - 3];
  const p4 = prices[prices.length - 4];

  // 4-bar momentum
  const momentum = current > p2 && p2 > p3 && p3 > p4;
  // Acceleration: last move > previous move
  const accel = (current - p2) > (p2 - p3);
  // Move significance
  const recentMove = (current - p4) / p4;
  const avgMove = atr(prices, 10) / current;

  if (momentum && accel && recentMove > avgMove * 1.8 && recentMove > 0) {
    const risk = current * 0.003;  // 0.3% SL
    return { action: "BUY", sl: current - risk, tp: current + risk * 2 };
  }
  return { action: null, sl: 0, tp: 0 };
}

// ── Strategy 3: Momentum Moon — Channel breakout with expansion filter ──
export function momentumMoonSignal(prices: number[]): SignalResult {
  if (prices.length < 18) return { action: null, sl: 0, tp: 0 };
  const lookback = prices.slice(-15, -1);
  const high = Math.max(...lookback);
  const low = Math.min(...lookback);
  const current = prices[prices.length - 1];
  const range = high - low;
  if (range <= 0) return { action: null, sl: 0, tp: 0 };

  // Range expansion: current range should be meaningful vs price
  const rangePct = range / current;
  if (rangePct < 0.001) return { action: null, sl: 0, tp: 0 }; // Too tight, skip

  const risk = range * 0.4;
  const reward = range * 0.9;

  if (current > high) {
    return { action: "BUY", sl: current - risk, tp: current + reward };
  }
  if (current < low) {
    return { action: "SELL", sl: current + risk, tp: current - reward };
  }
  return { action: null, sl: 0, tp: 0 };
}

// ── Strategy 4: Maker Chad — Bollinger reversion at Z>2.0 (more selective) ──
export function makerChadSignal(prices: number[]): SignalResult {
  if (prices.length < 25) return { action: null, sl: 0, tp: 0 };
  const lookback = prices.slice(-20);
  const mean = lookback.reduce((s, p) => s + p, 0) / 20;
  const stdDev = Math.sqrt(lookback.reduce((s, p) => s + (p - mean) ** 2, 0) / 20);
  const current = prices[prices.length - 1];
  const zScore = stdDev > 0 ? (current - mean) / stdDev : 0;

  // Higher z-score threshold = more selective = better win rate
  if (zScore < -2.0) {
    const risk = stdDev * 0.6;
    const target = mean - stdDev * 0.3; // Target slightly below mean (conservative)
    return { action: "BUY", sl: current - risk, tp: target };
  }
  if (zScore > 2.0) {
    const risk = stdDev * 0.6;
    const target = mean + stdDev * 0.3;
    return { action: "SELL", sl: current + risk, tp: target };
  }
  return { action: null, sl: 0, tp: 0 };
}

// ── Strategy 5: RSI Mean Reverter — Extreme RSI with ATR, 1:2 R:R ──
export function rsiReversalSignal(prices: number[]): SignalResult {
  if (prices.length < 20) return { action: null, sl: 0, tp: 0 };
  
  const currentRsi = rsi(prices, 14);
  const currentATR = atr(prices, 10);
  const current = prices[prices.length - 1];
  
  // More extreme thresholds = higher win rate
  if (currentRsi < 20) {
    return { action: "BUY", sl: current - currentATR * 1.2, tp: current + currentATR * 2.4 };
  }
  if (currentRsi > 80) {
    return { action: "SELL", sl: current + currentATR * 1.2, tp: current - currentATR * 2.4 };
  }
  return { action: null, sl: 0, tp: 0 };
}

// ── Strategy 6: VWAP Reclaim — Buy when price reclaims moving avg after dip ──
export function vwapReclaimSignal(prices: number[]): SignalResult {
  if (prices.length < 25) return { action: null, sl: 0, tp: 0 };
  
  const current = prices[prices.length - 1];
  const prev = prices[prices.length - 2];
  const vwap = sma(prices, 20); // Proxy VWAP with 20-period SMA
  const shortMA = sma(prices, 5);
  const currentATR = atr(prices, 10);

  // Compute previous short MA without allocating a new array
  const prevShortMA = prices.length >= 8
    ? (prices[prices.length - 4] + prices[prices.length - 5] + prices[prices.length - 6] + prices[prices.length - 7] + prices[prices.length - 8]) / 5
    : shortMA;

  // BUY: price was below VWAP, now reclaims it, and short-term trend is up
  if (prev < vwap && current >= vwap && shortMA > prevShortMA) {
    return { action: "BUY", sl: current - currentATR * 1.0, tp: current + currentATR * 2.2 };
  }
  // SELL: price was above VWAP, now drops below it, and short-term trend is down
  if (prev > vwap && current <= vwap && shortMA < prevShortMA) {
    return { action: "SELL", sl: current + currentATR * 1.0, tp: current - currentATR * 2.2 };
  }
  return { action: null, sl: 0, tp: 0 };
}

// ── Strategy 7: EMA Crossover — 8/21 EMA cross with momentum confirmation ──
export function emaCrossoverSignal(prices: number[]): SignalResult {
  if (prices.length < 25) return { action: null, sl: 0, tp: 0 };

  const current = prices[prices.length - 1];
  const ema8Now = ema(prices, 8);
  const ema21Now = ema(prices, 21);
  const ema8Prev = ema(prices.slice(0, -1), 8);
  const ema21Prev = ema(prices.slice(0, -1), 21);
  const currentATR = atr(prices, 10);

  // Bullish cross: EMA8 crosses above EMA21
  if (ema8Prev <= ema21Prev && ema8Now > ema21Now) {
    // Confirm with price above both EMAs
    if (current > ema8Now) {
      return { action: "BUY", sl: current - currentATR * 1.5, tp: current + currentATR * 3.0 };
    }
  }
  // Bearish cross: EMA8 crosses below EMA21
  if (ema8Prev >= ema21Prev && ema8Now < ema21Now) {
    if (current < ema8Now) {
      return { action: "SELL", sl: current + currentATR * 1.5, tp: current - currentATR * 3.0 };
    }
  }
  return { action: null, sl: 0, tp: 0 };
}
