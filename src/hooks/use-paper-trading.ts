import { useState, useEffect, useRef } from "react";
import { type StrategyName } from "@/lib/mock-data";

export interface PaperTrade {
  id: string;
  timestamp: number;
  strategy: StrategyName;
  side: "YES" | "NO";
  entryPrice: number;
  exitPrice: number;
  size: number;
  pnl: number;
  status: "filled" | "open";
}

export interface PaperPortfolio {
  strategyId: StrategyName;
  initialBalance: number;
  balance: number;
  equity: number;
  totalPnl: number;
  winRate: number;
  tradesCount: number;
  openPosition: {
    side: "YES" | "NO";
    entryPrice: number;
    entryTime: number;
    size: number;
    stopLoss: number;
    takeProfit: number;
  } | null;
  trades: PaperTrade[];
  equityCurve: { time: number; equity: number }[];
}

const INITIAL_BALANCE = 5000;
const POSITION_PCT = 0.04; // 4% per trade = ~$200

// ────────────────────────────────────────────────
// Strategy 1: Arb God — Mean reversion on 5-tick SMA
// Mirrors backtest: buy when price dips below short SMA, sell when it reverts
// ────────────────────────────────────────────────
function arbGodSignal(prices: number[]): { action: "BUY" | "SELL" | null; sl: number; tp: number } {
  if (prices.length < 8) return { action: null, sl: 0, tp: 0 };
  const lookback = prices.slice(-5);
  const avg = lookback.reduce((s, p) => s + p, 0) / 5;
  const current = prices[prices.length - 1];
  const deviation = (current - avg) / avg;

  // Buy when price dips 0.03% below 5-tick SMA (mean reversion entry)
  if (deviation < -0.0003) {
    return { action: "BUY", sl: current * 0.998, tp: current * 1.001 };
  }
  return { action: null, sl: 0, tp: 0 };
}

// ────────────────────────────────────────────────
// Strategy 2: Latency Sniper — Momentum burst detection
// Mirrors backtest: detects consecutive up-candles + acceleration
// Since we don't have per-tick volume, we use price velocity as proxy
// ────────────────────────────────────────────────
function latencySniperSignal(prices: number[]): { action: "BUY" | "SELL" | null; sl: number; tp: number } {
  if (prices.length < 10) return { action: null, sl: 0, tp: 0 };
  const current = prices[prices.length - 1];

  // Check for 3 consecutive higher prices (momentum)
  const p1 = prices[prices.length - 1];
  const p2 = prices[prices.length - 2];
  const p3 = prices[prices.length - 3];
  const p4 = prices[prices.length - 4];
  const momentum = p1 > p2 && p2 > p3 && p3 > p4;

  // Check price velocity: recent move faster than average
  const recentMove = Math.abs(p1 - p4) / p4;
  const avgMove = prices.slice(-10).reduce((sum, p, i, arr) => {
    if (i === 0) return 0;
    return sum + Math.abs(p - arr[i - 1]) / arr[i - 1];
  }, 0) / 9;

  const velocitySpike = recentMove > avgMove * 2.5;

  if (momentum && velocitySpike) {
    return { action: "BUY", sl: current * 0.9985, tp: current * 1.002 };
  }
  return { action: null, sl: 0, tp: 0 };
}

// ────────────────────────────────────────────────
// Strategy 3: Momentum Moon — Breakout trading
// Mirrors backtest: buys above 12-period high, sells below 12-period low
// ────────────────────────────────────────────────
function momentumMoonSignal(prices: number[]): { action: "BUY" | "SELL" | null; sl: number; tp: number } {
  if (prices.length < 15) return { action: null, sl: 0, tp: 0 };
  const lookback = prices.slice(-12, -1);
  const high = Math.max(...lookback);
  const low = Math.min(...lookback);
  const current = prices[prices.length - 1];
  const range = high - low;

  if (range <= 0) return { action: null, sl: 0, tp: 0 };

  if (current > high) {
    return { action: "BUY", sl: current - range * 0.5, tp: current + range * 0.8 };
  }
  if (current < low) {
    return { action: "SELL", sl: current + range * 0.5, tp: current - range * 0.8 };
  }
  return { action: null, sl: 0, tp: 0 };
}

// ────────────────────────────────────────────────
// Strategy 4: Maker Chad — Bollinger band mean reversion
// Mirrors backtest: buys at -1.5 z-score, sells at +1.5 z-score, exits near mean
// ────────────────────────────────────────────────
function makerChadSignal(prices: number[]): { action: "BUY" | "SELL" | null; sl: number; tp: number } {
  if (prices.length < 25) return { action: null, sl: 0, tp: 0 };
  const lookback = prices.slice(-20);
  const mean = lookback.reduce((s, p) => s + p, 0) / 20;
  const stdDev = Math.sqrt(lookback.reduce((s, p) => s + (p - mean) ** 2, 0) / 20);
  const current = prices[prices.length - 1];
  const zScore = stdDev > 0 ? (current - mean) / stdDev : 0;

  if (zScore < -1.5) {
    return { action: "BUY", sl: current - stdDev * 2, tp: mean };
  }
  if (zScore > 1.5) {
    return { action: "SELL", sl: current + stdDev * 2, tp: mean };
  }
  return { action: null, sl: 0, tp: 0 };
}

// Maximum hold time per strategy (in seconds)
const MAX_HOLD_SEC: Record<StrategyName, number> = {
  arb_god: 30,       // Quick mean reversion, exit fast
  latency_sniper: 15, // Momentum scalp, very short hold
  momentum_moon: 60,  // Breakout ride, hold longer
  maker_chad: 90,     // Bollinger reversion, patient
};

export const usePaperTrading = (btcPrice: number, volume24h: number) => {
  const [portfolios, setPortfolios] = useState<Record<StrategyName, PaperPortfolio>>(() => {
    const strategies: StrategyName[] = ["arb_god", "latency_sniper", "momentum_moon", "maker_chad"];
    const initial: Record<string, PaperPortfolio> = {};
    for (const s of strategies) {
      initial[s] = {
        strategyId: s,
        initialBalance: INITIAL_BALANCE,
        balance: INITIAL_BALANCE,
        equity: INITIAL_BALANCE,
        totalPnl: 0,
        winRate: 0,
        tradesCount: 0,
        openPosition: null,
        trades: [],
        equityCurve: [],
      };
    }
    return initial as Record<StrategyName, PaperPortfolio>;
  });

  const priceHistory = useRef<number[]>([]);
  const tickCount = useRef(0);

  useEffect(() => {
    if (btcPrice <= 0) return;

    // Deduplicate identical prices (WebSocket can send same price multiple times)
    const lastPrice = priceHistory.current[priceHistory.current.length - 1];
    if (lastPrice === btcPrice && priceHistory.current.length > 0) return;

    priceHistory.current.push(btcPrice);
    if (priceHistory.current.length > 200) priceHistory.current.shift();

    tickCount.current++;
    const prices = priceHistory.current;
    const now = Date.now();

    setPortfolios(prev => {
      const next = { ...prev };

      const processStrategy = (
        id: StrategyName,
        signal: { action: "BUY" | "SELL" | null; sl: number; tp: number },
      ) => {
        const p = { ...next[id] };
        const posSize = Math.floor(p.balance * POSITION_PCT);

        // ── ENTRY LOGIC ──
        if (!p.openPosition && signal.action && posSize > 10) {
          const side: "YES" | "NO" = signal.action === "BUY" ? "YES" : "NO";
          // Only momentum_moon and maker_chad can go short (NO)
          if (side === "NO" && id !== "momentum_moon" && id !== "maker_chad") {
            // Skip short for arb_god and latency_sniper
          } else {
            p.openPosition = {
              side,
              entryPrice: btcPrice,
              entryTime: now,
              size: posSize,
              stopLoss: signal.sl,
              takeProfit: signal.tp,
            };
          }
        }

        // ── EXIT LOGIC ──
        if (p.openPosition) {
          const elapsedSec = (now - p.openPosition.entryTime) / 1000;
          const maxHold = MAX_HOLD_SEC[id];

          // Check stop loss / take profit
          const hitSL = p.openPosition.side === "YES"
            ? btcPrice <= p.openPosition.stopLoss
            : btcPrice >= p.openPosition.stopLoss;
          const hitTP = p.openPosition.side === "YES"
            ? btcPrice >= p.openPosition.takeProfit
            : btcPrice <= p.openPosition.takeProfit;

          // Check reversal signal
          const reversalExit =
            (p.openPosition.side === "YES" && signal.action === "SELL") ||
            (p.openPosition.side === "NO" && signal.action === "BUY");

          const shouldExit = hitSL || hitTP || reversalExit || elapsedSec > maxHold;

          if (shouldExit) {
            const pnlPct = p.openPosition.side === "YES"
              ? (btcPrice - p.openPosition.entryPrice) / p.openPosition.entryPrice
              : (p.openPosition.entryPrice - btcPrice) / p.openPosition.entryPrice;
            const pnl = +(pnlPct * p.openPosition.size).toFixed(2);

            const trade: PaperTrade = {
              id: `${id}-${now}`,
              timestamp: now,
              strategy: id,
              side: p.openPosition.side,
              entryPrice: p.openPosition.entryPrice,
              exitPrice: btcPrice,
              size: p.openPosition.size,
              pnl,
              status: "filled",
            };

            p.trades = [trade, ...p.trades].slice(0, 100);
            p.balance = +(p.balance + pnl).toFixed(2);
            p.openPosition = null;

            const wins = p.trades.filter(t => t.pnl > 0).length;
            p.tradesCount = p.trades.length;
            p.winRate = p.tradesCount > 0 ? +((wins / p.tradesCount) * 100).toFixed(1) : 0;
          }
        }

        // ── EQUITY CALCULATION ──
        if (p.openPosition) {
          const unrealizedPct = p.openPosition.side === "YES"
            ? (btcPrice - p.openPosition.entryPrice) / p.openPosition.entryPrice
            : (p.openPosition.entryPrice - btcPrice) / p.openPosition.entryPrice;
          p.equity = +(p.balance + unrealizedPct * p.openPosition.size).toFixed(2);
        } else {
          p.equity = p.balance;
        }

        p.totalPnl = +(p.equity - INITIAL_BALANCE).toFixed(2);

        // Add equity curve point every 3 ticks (~3s per tick = ~9s between points)
        if (tickCount.current % 3 === 0) {
          p.equityCurve = [...p.equityCurve, { time: now, equity: p.equity }].slice(-200);
        }

        next[id] = p;
      };

      processStrategy("arb_god", arbGodSignal(prices));
      processStrategy("latency_sniper", latencySniperSignal(prices));
      processStrategy("momentum_moon", momentumMoonSignal(prices));
      processStrategy("maker_chad", makerChadSignal(prices));

      return next;
    });
  }, [btcPrice]);

  const allTrades = Object.values(portfolios)
    .flatMap(p => p.trades)
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 50);

  const totalPnl = Object.values(portfolios).reduce((s, p) => s + p.totalPnl, 0);
  const totalEquity = Object.values(portfolios).reduce((s, p) => s + p.equity, 0);

  return { portfolios, allTrades, totalPnl, totalEquity };
};
