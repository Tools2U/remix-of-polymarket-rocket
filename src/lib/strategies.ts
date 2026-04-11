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

  // Volatility gate: only trade in moderate conditions
  const recentATR = atr(prices, 8);
  const atrPct = recentATR / current;
  if (atrPct > 0.006 || atrPct < 0.0001) return { action: null, sl: 0, tp: 0 };

  const risk = current * 0.003;  // 0.3% risk
  const reward = risk * 3.0;     // 1:3 R:R — let winners run

  // Tighter entry: need stronger deviation + trend confirmation
  const shortMA = sma(prices, 3);
  if (deviation < -0.001 && shortMA < current) {
    // Price below avg but bouncing — mean reversion BUY
    return { action: "BUY", sl: current - risk, tp: current + reward };
  }
  if (deviation > 0.001 && shortMA > current) {
    // Price above avg but fading — mean reversion SELL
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
  // Move significance — require strong momentum burst
  const recentMove = (current - p4) / p4;
  const avgMove = atr(prices, 10) / current;

  // Also require RSI > 55 for momentum confirmation
  const currentRsi = rsi(prices, 14);

  if (momentum && accel && recentMove > avgMove * 2.5 && recentMove > 0.001 && currentRsi > 55) {
    const risk = current * 0.004;  // 0.4% SL
    return { action: "BUY", sl: current - risk, tp: current + risk * 3 };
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

  // Range expansion: require meaningful range
  const rangePct = range / current;
  if (rangePct < 0.002) return { action: null, sl: 0, tp: 0 }; // Need 0.2%+ range

  const risk = range * 0.3;
  const reward = range * 1.2; // 1:4 R:R on breakouts — let them run

  // Require breakout by at least 10% of range (not just 1 tick over)
  if (current > high + range * 0.1) {
    return { action: "BUY", sl: current - risk, tp: current + reward };
  }
  if (current < low - range * 0.1) {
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

  // Z > 2.5 = very selective = higher win rate
  if (zScore < -2.5) {
    const risk = stdDev * 0.5;
    const target = mean; // Target full mean reversion
    return { action: "BUY", sl: current - risk, tp: target };
  }
  if (zScore > 2.5) {
    const risk = stdDev * 0.5;
    const target = mean;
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
  
  // Ultra-extreme RSI thresholds for high conviction
  if (currentRsi < 15) {
    return { action: "BUY", sl: current - currentATR * 1.0, tp: current + currentATR * 3.0 };
  }
  if (currentRsi > 85) {
    return { action: "SELL", sl: current + currentATR * 1.0, tp: current - currentATR * 3.0 };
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

  // Require RSI confirmation for reclaim trades
  const currentRsi = rsi(prices, 14);

  // BUY: price reclaims VWAP + uptrend + RSI not overbought
  if (prev < vwap && current >= vwap && shortMA > prevShortMA && currentRsi > 40 && currentRsi < 65) {
    return { action: "BUY", sl: current - currentATR * 0.8, tp: current + currentATR * 2.5 };
  }
  // SELL: price drops below VWAP + downtrend + RSI not oversold
  if (prev > vwap && current <= vwap && shortMA < prevShortMA && currentRsi > 35 && currentRsi < 60) {
    return { action: "SELL", sl: current + currentATR * 0.8, tp: current - currentATR * 2.5 };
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

  // Require RSI alignment for cross confirmation
  const currentRsi = rsi(prices, 14);

  // Bullish cross: EMA8 crosses above EMA21 + RSI rising (>50)
  if (ema8Prev <= ema21Prev && ema8Now > ema21Now) {
    if (current > ema8Now && currentRsi > 50) {
      return { action: "BUY", sl: current - currentATR * 1.2, tp: current + currentATR * 3.5 };
    }
  }
  // Bearish cross: EMA8 crosses below EMA21 + RSI falling (<50)
  if (ema8Prev >= ema21Prev && ema8Now < ema21Now) {
    if (current < ema8Now && currentRsi < 50) {
      return { action: "SELL", sl: current + currentATR * 1.2, tp: current - currentATR * 3.5 };
    }
  }
  return { action: null, sl: 0, tp: 0 };
}
