// ── Pure strategy signal functions ──
// Each returns { action, sl, tp } based on a price history array.
// All use deterministic technical analysis — no randomness.
// IMPORTANT: These operate on 1-second tick data from Binance WebSocket.
// ATR and thresholds are calibrated for this frequency.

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

// ATR on tick data — uses wider window for stability
function atr(prices: number[], period: number): number {
  if (prices.length < period + 1) return 0;
  const slice = prices.slice(-(period + 1));
  let sum = 0;
  for (let i = 1; i < slice.length; i++) {
    sum += Math.abs(slice[i] - slice[i - 1]);
  }
  return sum / period;
}

// ATR as percentage — more useful for threshold comparison
function atrPct(prices: number[], period: number): number {
  const a = atr(prices, period);
  const current = prices[prices.length - 1];
  return current > 0 ? a / current : 0;
}

function rsi(prices: number[], period: number): number {
  if (prices.length < period + 1) return 50;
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

// Trend strength: % of last N bars that moved in same direction
function trendStrength(prices: number[], period: number): { up: number; down: number } {
  if (prices.length < period + 1) return { up: 0.5, down: 0.5 };
  const slice = prices.slice(-(period + 1));
  let up = 0, down = 0;
  for (let i = 1; i < slice.length; i++) {
    if (slice[i] > slice[i - 1]) up++;
    else if (slice[i] < slice[i - 1]) down++;
  }
  return { up: up / period, down: down / period };
}

// ── Strategy 1: Arb God — Mean reversion with multi-confirmation ──
// Requires: price deviates from SMA, then starts reverting (confirmed by short MA cross)
// Uses wider ATR window (50 ticks) for stable risk levels
export function arbGodSignal(prices: number[]): SignalResult {
  if (prices.length < 60) return { action: null, sl: 0, tp: 0 };
  const avg = sma(prices, 30);
  const current = prices[prices.length - 1];
  const deviation = (current - avg) / avg;

  // Need sufficient data for stable ATR
  const wideATR = atr(prices, 50);
  const atrP = wideATR / current;
  
  // Only trade in moderate volatility — not too flat, not too wild
  if (atrP < 0.00005 || atrP > 0.005) return { action: null, sl: 0, tp: 0 };

  // Risk = 1.5x ATR, Reward = 3x ATR → 1:2 R:R
  const risk = wideATR * 1.5;
  const reward = wideATR * 3.0;

  // Confirm reversion: short MA crossing back toward long MA
  const shortMA = sma(prices, 8);
  const prevShortMA = sma(prices.slice(0, -3), 8);
  
  // RSI must be in recovery zone, not extreme
  const currentRsi = rsi(prices, 20);

  // BUY: Price below avg, short MA turning up, RSI recovering from low
  if (deviation < -0.0015 && shortMA > prevShortMA && currentRsi > 35 && currentRsi < 55) {
    return { action: "BUY", sl: current - risk, tp: current + reward };
  }
  // SELL: Price above avg, short MA turning down, RSI falling from high  
  if (deviation > 0.0015 && shortMA < prevShortMA && currentRsi > 45 && currentRsi < 65) {
    return { action: "SELL", sl: current + risk, tp: current - reward };
  }
  return { action: null, sl: 0, tp: 0 };
}

// ── Strategy 2: Latency Sniper — Strong momentum burst with acceleration ──
// Requires 5 consecutive up bars + accelerating moves + RSI confirmation
export function latencySniperSignal(prices: number[]): SignalResult {
  if (prices.length < 60) return { action: null, sl: 0, tp: 0 };
  const current = prices[prices.length - 1];

  // Check for 5-bar consecutive momentum
  let consecutive = 0;
  for (let i = prices.length - 1; i > prices.length - 7 && i > 0; i--) {
    if (prices[i] > prices[i - 1]) consecutive++;
    else break;
  }
  if (consecutive < 5) return { action: null, sl: 0, tp: 0 };

  // Acceleration: each move larger than previous
  const m1 = prices[prices.length - 1] - prices[prices.length - 2];
  const m2 = prices[prices.length - 2] - prices[prices.length - 3];
  if (m1 <= m2) return { action: null, sl: 0, tp: 0 };

  // Total move must exceed 2x average ATR (meaningful burst)
  const wideATR = atr(prices, 50);
  const burstSize = current - prices[prices.length - 6];
  if (burstSize < wideATR * 2.0) return { action: null, sl: 0, tp: 0 };

  // RSI must show strong momentum (>58) but not extreme overbought (>80)
  const currentRsi = rsi(prices, 20);
  if (currentRsi < 58 || currentRsi > 80) return { action: null, sl: 0, tp: 0 };

  // Trend must be aligned on longer timeframe
  const trend = trendStrength(prices, 30);
  if (trend.up < 0.55) return { action: null, sl: 0, tp: 0 };

  const risk = wideATR * 1.5;
  return { action: "BUY", sl: current - risk, tp: current + risk * 2.5 };
}

// ── Strategy 3: Momentum Moon — Channel breakout with expansion filter ──
// Uses 60-tick channel, requires decisive breakout + volume expansion proxy
export function momentumMoonSignal(prices: number[]): SignalResult {
  if (prices.length < 80) return { action: null, sl: 0, tp: 0 };
  const lookback = prices.slice(-60, -1);
  const high = Math.max(...lookback);
  const low = Math.min(...lookback);
  const current = prices[prices.length - 1];
  const range = high - low;
  if (range <= 0) return { action: null, sl: 0, tp: 0 };

  // Range must be meaningful (at least 0.05% of price)
  const rangePct = range / current;
  if (rangePct < 0.0005) return { action: null, sl: 0, tp: 0 };

  // Breakout must clear by at least 20% of range (not noise)
  const breakoutThreshold = range * 0.2;
  
  // Also check that recent ATR is expanding (volatility expansion)
  const recentATR = atr(prices.slice(-20), 15);
  const olderATR = atr(prices.slice(-50, -20), 15);
  if (olderATR > 0 && recentATR / olderATR < 1.2) return { action: null, sl: 0, tp: 0 }; // Need expansion

  const risk = range * 0.35;
  const reward = range * 0.8; // Target: ~2.3:1 R:R

  if (current > high + breakoutThreshold) {
    // Confirm with trend alignment
    const trend = trendStrength(prices, 20);
    if (trend.up < 0.55) return { action: null, sl: 0, tp: 0 };
    return { action: "BUY", sl: current - risk, tp: current + reward };
  }
  if (current < low - breakoutThreshold) {
    const trend = trendStrength(prices, 20);
    if (trend.down < 0.55) return { action: null, sl: 0, tp: 0 };
    return { action: "SELL", sl: current + risk, tp: current - reward };
  }
  return { action: null, sl: 0, tp: 0 };
}

// ── Strategy 4: Maker Chad — Bollinger reversion at extreme Z-scores ──
// Uses 50-tick lookback for stable stats, Z > 3.0 for high selectivity
export function makerChadSignal(prices: number[]): SignalResult {
  if (prices.length < 60) return { action: null, sl: 0, tp: 0 };
  const lookback = prices.slice(-50);
  const mean = lookback.reduce((s, p) => s + p, 0) / 50;
  const stdDev = Math.sqrt(lookback.reduce((s, p) => s + (p - mean) ** 2, 0) / 50);
  const current = prices[prices.length - 1];
  if (stdDev <= 0) return { action: null, sl: 0, tp: 0 };
  const zScore = (current - mean) / stdDev;

  // Only trade at Z > 3.0 for very high conviction
  // Confirm that price is starting to revert (last 3 bars moving back toward mean)
  if (zScore < -3.0) {
    const recentTrend = current - prices[prices.length - 4];
    if (recentTrend <= 0) return { action: null, sl: 0, tp: 0 }; // Must be bouncing
    
    const risk = stdDev * 0.8;
    const target = mean + (current - mean) * 0.5; // Target 50% reversion to mean
    return { action: "BUY", sl: current - risk, tp: target };
  }
  if (zScore > 3.0) {
    const recentTrend = current - prices[prices.length - 4];
    if (recentTrend >= 0) return { action: null, sl: 0, tp: 0 }; // Must be fading

    const risk = stdDev * 0.8;
    const target = mean + (current - mean) * 0.5;
    return { action: "SELL", sl: current + risk, tp: target };
  }
  return { action: null, sl: 0, tp: 0 };
}

// ── Strategy 5: RSI Mean Reverter — Extreme RSI with trend reversal confirmation ──
export function rsiReversalSignal(prices: number[]): SignalResult {
  if (prices.length < 60) return { action: null, sl: 0, tp: 0 };
  
  const currentRsi = rsi(prices, 20);
  const prevRsi = rsi(prices.slice(0, -3), 20);
  const wideATR = atr(prices, 50);
  const current = prices[prices.length - 1];
  
  // Ultra-extreme RSI with reversal confirmation (RSI must be turning)
  if (currentRsi < 18 && currentRsi > prevRsi) {
    // RSI was extreme and is now recovering → BUY
    return { action: "BUY", sl: current - wideATR * 2.0, tp: current + wideATR * 4.0 };
  }
  if (currentRsi > 82 && currentRsi < prevRsi) {
    // RSI was extreme and is now falling → SELL
    return { action: "SELL", sl: current + wideATR * 2.0, tp: current - wideATR * 4.0 };
  }
  return { action: null, sl: 0, tp: 0 };
}

// ── Strategy 6: VWAP Reclaim — Price reclaims moving avg after dip ──
export function vwapReclaimSignal(prices: number[]): SignalResult {
  if (prices.length < 80) return { action: null, sl: 0, tp: 0 };
  
  const current = prices[prices.length - 1];
  const prev = prices[prices.length - 4]; // Compare against 4 ticks ago for stability
  const vwap = sma(prices, 50); // Proxy VWAP with 50-period SMA
  const shortMA = sma(prices, 10);
  const prevShortMA = sma(prices.slice(0, -5), 10);
  const wideATR = atr(prices, 50);

  // RSI confirmation
  const currentRsi = rsi(prices, 20);

  // BUY: price just crossed above VWAP + short MA trending up + RSI supportive
  if (prev < vwap && current >= vwap && current > vwap * 1.0001 && shortMA > prevShortMA && currentRsi > 42 && currentRsi < 62) {
    // Must not be in a strong downtrend
    const trend = trendStrength(prices, 30);
    if (trend.down > 0.6) return { action: null, sl: 0, tp: 0 };
    return { action: "BUY", sl: current - wideATR * 1.5, tp: current + wideATR * 3.5 };
  }
  // SELL: price dropped below VWAP + short MA trending down
  if (prev > vwap && current <= vwap && current < vwap * 0.9999 && shortMA < prevShortMA && currentRsi > 38 && currentRsi < 58) {
    const trend = trendStrength(prices, 30);
    if (trend.up > 0.6) return { action: null, sl: 0, tp: 0 };
    return { action: "SELL", sl: current + wideATR * 1.5, tp: current - wideATR * 3.5 };
  }
  return { action: null, sl: 0, tp: 0 };
}

// ── Strategy 7: EMA Crossover — 12/30 EMA cross with multi-confirmation ──
export function emaCrossoverSignal(prices: number[]): SignalResult {
  if (prices.length < 80) return { action: null, sl: 0, tp: 0 };

  const current = prices[prices.length - 1];
  const ema12Now = ema(prices, 12);
  const ema30Now = ema(prices, 30);
  const ema12Prev = ema(prices.slice(0, -3), 12);
  const ema30Prev = ema(prices.slice(0, -3), 30);
  const wideATR = atr(prices, 50);

  const currentRsi = rsi(prices, 20);

  // Bullish cross: EMA12 crosses above EMA30
  if (ema12Prev <= ema30Prev && ema12Now > ema30Now) {
    // Confirm: price above both EMAs, RSI in healthy range, trend aligned
    if (current > ema12Now && currentRsi > 48 && currentRsi < 70) {
      const trend = trendStrength(prices, 20);
      if (trend.up < 0.5) return { action: null, sl: 0, tp: 0 };
      return { action: "BUY", sl: current - wideATR * 2.0, tp: current + wideATR * 5.0 };
    }
  }
  // Bearish cross
  if (ema12Prev >= ema30Prev && ema12Now < ema30Now) {
    if (current < ema12Now && currentRsi > 30 && currentRsi < 52) {
      const trend = trendStrength(prices, 20);
      if (trend.down < 0.5) return { action: null, sl: 0, tp: 0 };
      return { action: "SELL", sl: current + wideATR * 2.0, tp: current - wideATR * 5.0 };
    }
  }
  return { action: null, sl: 0, tp: 0 };
}
