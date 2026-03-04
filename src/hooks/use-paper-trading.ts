import { useState, useEffect, useRef, useCallback } from "react";
import { type StrategyName } from "@/lib/mock-data";
import { supabase } from "@/integrations/supabase/client";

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
  exitReason?: "sl" | "tp" | "timeout" | "signal";
  entryTime: number;
  holdDuration: number; // seconds
}

export interface PaperPortfolio {
  strategyId: StrategyName;
  initialBalance: number;
  balance: number;
  equity: number;
  totalPnl: number;
  winRate: number;
  tradesCount: number;
  maxDrawdown: number;
  bestTrade: number;
  worstTrade: number;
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

const INITIAL_BALANCE = 10000;
const POSITION_PCT = 0.06; // 6% per trade
const STRATEGIES: StrategyName[] = ["arb_god", "latency_sniper", "momentum_moon", "maker_chad", "rsi_reversal"];

// ── PnL helper (matches backtest exactly) ──
function calcPnl(side: "YES" | "NO", entry: number, exit: number, size: number): number {
  const pct = side === "YES"
    ? (exit - entry) / entry
    : (entry - exit) / entry;
  return +(pct * size).toFixed(2);
}

// ── Strategy 1: Arb God — Mean reversion on 5-tick SMA ──
function arbGodSignal(prices: number[]): { action: "BUY" | "SELL" | null; sl: number; tp: number } {
  if (prices.length < 8) return { action: null, sl: 0, tp: 0 };
  const lookback = prices.slice(-5);
  const avg = lookback.reduce((s, p) => s + p, 0) / 5;
  const current = prices[prices.length - 1];
  const deviation = (current - avg) / avg;

  if (deviation < -0.00025) {
    return { action: "BUY", sl: current * 0.9955, tp: current * 1.0035 };
  }
  if (deviation > 0.00025) {
    return { action: "SELL", sl: current * 1.0045, tp: current * 0.9965 };
  }
  return { action: null, sl: 0, tp: 0 };
}

// ── Strategy 2: Latency Sniper — Momentum burst ──
function latencySniperSignal(prices: number[]): { action: "BUY" | "SELL" | null; sl: number; tp: number } {
  if (prices.length < 10) return { action: null, sl: 0, tp: 0 };
  const current = prices[prices.length - 1];
  const p1 = prices[prices.length - 1];
  const p2 = prices[prices.length - 2];
  const p3 = prices[prices.length - 3];
  const p4 = prices[prices.length - 4];
  const momentum = p1 > p2 && p2 > p3 && p3 > p4;

  const recentMove = Math.abs(p1 - p4) / p4;
  const avgMove = prices.slice(-10).reduce((sum, p, i, arr) => {
    if (i === 0) return 0;
    return sum + Math.abs(p - arr[i - 1]) / arr[i - 1];
  }, 0) / 9;

  if (momentum && recentMove > avgMove * 2.2) {
    return { action: "BUY", sl: current * 0.997, tp: current * 1.005 };
  }
  return { action: null, sl: 0, tp: 0 };
}

// ── Strategy 3: Momentum Moon — Breakout ──
function momentumMoonSignal(prices: number[]): { action: "BUY" | "SELL" | null; sl: number; tp: number } {
  if (prices.length < 15) return { action: null, sl: 0, tp: 0 };
  const lookback = prices.slice(-12, -1);
  const high = Math.max(...lookback);
  const low = Math.min(...lookback);
  const current = prices[prices.length - 1];
  const range = high - low;
  if (range <= 0) return { action: null, sl: 0, tp: 0 };

  if (current > high) {
    return { action: "BUY", sl: current - range * 0.5, tp: current + range * 1.2 };
  }
  if (current < low) {
    return { action: "SELL", sl: current + range * 0.5, tp: current - range * 1.2 };
  }
  return { action: null, sl: 0, tp: 0 };
}

// ── Strategy 4: Maker Chad — Bollinger reversion ──
function makerChadSignal(prices: number[]): { action: "BUY" | "SELL" | null; sl: number; tp: number } {
  if (prices.length < 25) return { action: null, sl: 0, tp: 0 };
  const lookback = prices.slice(-20);
  const mean = lookback.reduce((s, p) => s + p, 0) / 20;
  const stdDev = Math.sqrt(lookback.reduce((s, p) => s + (p - mean) ** 2, 0) / 20);
  const current = prices[prices.length - 1];
  const zScore = stdDev > 0 ? (current - mean) / stdDev : 0;

  if (zScore < -1.3) {
    return { action: "BUY", sl: current - stdDev * 1.0, tp: mean };
  }
  if (zScore > 1.3) {
    return { action: "SELL", sl: current + stdDev * 1.0, tp: mean };
  }
  return { action: null, sl: 0, tp: 0 };
}

// ── Strategy 5: RSI Mean Reverter — RSI extremes + ATR-based stops ──
function rsiReversalSignal(prices: number[]): { action: "BUY" | "SELL" | null; sl: number; tp: number } {
  if (prices.length < 20) return { action: null, sl: 0, tp: 0 };
  
  const period = 14;
  const changes = prices.slice(-period - 1).map((p, i, arr) => i === 0 ? 0 : p - arr[i - 1]).slice(1);
  let avgGain = 0, avgLoss = 0;
  for (const c of changes) {
    if (c > 0) avgGain += c;
    else avgLoss += Math.abs(c);
  }
  avgGain /= period;
  avgLoss /= period;
  const rs = avgLoss > 0 ? avgGain / avgLoss : 100;
  const rsi = 100 - (100 / (1 + rs));
  
  const atrPeriod = 10;
  const recentPrices = prices.slice(-atrPeriod - 1);
  let atrSum = 0;
  for (let i = 1; i < recentPrices.length; i++) {
    atrSum += Math.abs(recentPrices[i] - recentPrices[i - 1]);
  }
  const atr = atrSum / atrPeriod;
  
  const current = prices[prices.length - 1];
  
  if (rsi < 25) {
    return { action: "BUY", sl: current - atr * 1.5, tp: current + atr * 2.5 };
  }
  if (rsi > 75) {
    return { action: "SELL", sl: current + atr * 1.5, tp: current - atr * 2.5 };
  }
  return { action: null, sl: 0, tp: 0 };
}

// Maximum hold time per strategy (seconds)
const MAX_HOLD_SEC: Record<StrategyName, number> = {
  arb_god: 30,
  latency_sniper: 15,
  momentum_moon: 60,
  maker_chad: 90,
  rsi_reversal: 120,
};

// Which strategies can go short
const CAN_SHORT: Record<StrategyName, boolean> = {
  arb_god: true,
  latency_sniper: false, // momentum-only, long bias
  momentum_moon: true,
  maker_chad: true,
  rsi_reversal: true,
};

// Save trade to DB (fire-and-forget)
const persistedIds = new Set<string>();

function persistTrade(trade: PaperTrade) {
  if (persistedIds.has(trade.id)) return;
  persistedIds.add(trade.id);

  supabase.from("paper_trades").insert({
    strategy: trade.strategy,
    side: trade.side,
    entry_price: trade.entryPrice,
    exit_price: trade.exitPrice,
    size: trade.size,
    pnl: trade.pnl,
    entry_time: new Date(trade.entryTime).toISOString(),
    exit_time: new Date(trade.timestamp).toISOString(),
    exit_reason: trade.exitReason || null,
  }).then(({ error }) => {
    if (error) {
      console.warn("Failed to persist trade:", error.message);
      persistedIds.delete(trade.id);
    }
  });
}

function createEmptyPortfolio(s: StrategyName): PaperPortfolio {
  return {
    strategyId: s,
    initialBalance: INITIAL_BALANCE,
    balance: INITIAL_BALANCE,
    equity: INITIAL_BALANCE,
    totalPnl: 0,
    winRate: 0,
    tradesCount: 0,
    maxDrawdown: 0,
    bestTrade: 0,
    worstTrade: 0,
    openPosition: null,
    trades: [],
    equityCurve: [],
  };
}

export const usePaperTrading = (btcPrice: number, volume24h: number, activeStrategies?: Set<StrategyName>) => {
  const [portfolios, setPortfolios] = useState<Record<StrategyName, PaperPortfolio>>(() => {
    const initial: Record<string, PaperPortfolio> = {};
    for (const s of STRATEGIES) {
      initial[s] = createEmptyPortfolio(s);
    }
    return initial as Record<StrategyName, PaperPortfolio>;
  });

  const priceHistory = useRef<number[]>([]);
  const tickCount = useRef(0);
  const hasLoadedHistory = useRef(false);

  // Load persisted trades from DB on mount
  useEffect(() => {
    if (hasLoadedHistory.current) return;
    hasLoadedHistory.current = true;

    supabase
      .from("paper_trades")
      .select("*")
      .order("created_at", { ascending: true })
      .limit(5000)
      .then(({ data, error }) => {
        if (error || !data || data.length === 0) return;

        setPortfolios(prev => {
          const next = { ...prev };
          for (const s of STRATEGIES) {
            const stratTrades = data.filter(t => t.strategy === s);
            if (stratTrades.length === 0) continue;

            const p = createEmptyPortfolio(s);
            let balance = INITIAL_BALANCE;
            let peak = INITIAL_BALANCE;
            let maxDD = 0;
            let best = -Infinity;
            let worst = Infinity;

            for (const t of stratTrades) {
              const pnl = Number(t.pnl);
              balance = +(balance + pnl).toFixed(2);
              if (balance > peak) peak = balance;
              const dd = peak - balance;
              if (dd > maxDD) maxDD = dd;
              if (pnl > best) best = pnl;
              if (pnl < worst) worst = pnl;

              const entryTime = new Date(t.entry_time).getTime();
              const exitTime = new Date(t.exit_time).getTime();

              p.trades.push({
                id: t.id,
                timestamp: exitTime,
                entryTime,
                holdDuration: Math.round((exitTime - entryTime) / 1000),
                strategy: t.strategy as StrategyName,
                side: t.side as "YES" | "NO",
                entryPrice: Number(t.entry_price),
                exitPrice: Number(t.exit_price),
                size: Number(t.size),
                pnl,
                status: "filled",
                exitReason: t.exit_reason as PaperTrade["exitReason"],
              });
            }

            p.balance = balance;
            p.equity = balance;
            p.totalPnl = +(balance - INITIAL_BALANCE).toFixed(2);
            p.tradesCount = p.trades.length;
            p.maxDrawdown = +maxDD.toFixed(2);
            p.bestTrade = best === -Infinity ? 0 : +best.toFixed(2);
            p.worstTrade = worst === Infinity ? 0 : +worst.toFixed(2);
            const wins = p.trades.filter(t => t.pnl > 0).length;
            p.winRate = p.tradesCount > 0 ? +((wins / p.tradesCount) * 100).toFixed(1) : 0;
            next[s] = p;
          }
          return next;
        });
      });
  }, []);

  useEffect(() => {
    if (btcPrice <= 0) return;

    const lastPrice = priceHistory.current[priceHistory.current.length - 1];
    if (lastPrice === btcPrice && priceHistory.current.length > 0) return;

    priceHistory.current.push(btcPrice);
    if (priceHistory.current.length > 300) priceHistory.current.shift();

    tickCount.current++;
    const prices = priceHistory.current;
    const now = Date.now();

    setPortfolios(prev => {
      const next = { ...prev };

      const processStrategy = (
        id: StrategyName,
        signal: { action: "BUY" | "SELL" | null; sl: number; tp: number },
      ) => {
        // Skip if strategy is paused
        if (activeStrategies && !activeStrategies.has(id)) {
          next[id] = { ...next[id] };
          // Still update equity for open positions but don't open new ones
          const p = next[id];
          if (p.openPosition) {
            // Force close open position when paused
            const pnl = calcPnl(p.openPosition.side, p.openPosition.entryPrice, btcPrice, p.openPosition.size);
            const trade: PaperTrade = {
              id: `${id}-${now}-pause`,
              timestamp: now,
              entryTime: p.openPosition.entryTime,
              holdDuration: Math.round((now - p.openPosition.entryTime) / 1000),
              strategy: id,
              side: p.openPosition.side,
              entryPrice: p.openPosition.entryPrice,
              exitPrice: btcPrice,
              size: p.openPosition.size,
              pnl,
              status: "filled",
              exitReason: "signal",
            };
            persistTrade(trade);
            p.trades = [trade, ...p.trades];
            p.balance = +(p.balance + pnl).toFixed(2);
            p.openPosition = null;
            p.equity = p.balance;
            p.totalPnl = +(p.equity - INITIAL_BALANCE).toFixed(2);
            const wins = p.trades.filter(t => t.pnl > 0).length;
            p.tradesCount = p.trades.length;
            p.winRate = p.tradesCount > 0 ? +((wins / p.tradesCount) * 100).toFixed(1) : 0;
          }
          return;
        }

        const p = { ...next[id] };
        const posSize = Math.floor(p.balance * POSITION_PCT);

        // ── ENTRY ──
        if (!p.openPosition && signal.action && posSize > 10) {
          const side: "YES" | "NO" = signal.action === "BUY" ? "YES" : "NO";
          // Respect short capability
          if (side === "NO" && !CAN_SHORT[id]) {
            // Skip — this strategy is long-only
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

        // ── EXIT ──
        if (p.openPosition) {
          const elapsedSec = (now - p.openPosition.entryTime) / 1000;
          const maxHold = MAX_HOLD_SEC[id];

          const hitSL = p.openPosition.side === "YES"
            ? btcPrice <= p.openPosition.stopLoss
            : btcPrice >= p.openPosition.stopLoss;
          const hitTP = p.openPosition.side === "YES"
            ? btcPrice >= p.openPosition.takeProfit
            : btcPrice <= p.openPosition.takeProfit;

          let exitReason: PaperTrade["exitReason"] | null = null;
          if (hitSL) exitReason = "sl";
          else if (hitTP) exitReason = "tp";
          else if (elapsedSec > maxHold) exitReason = "timeout";

          if (exitReason) {
            const pnl = calcPnl(p.openPosition.side, p.openPosition.entryPrice, btcPrice, p.openPosition.size);

            const trade: PaperTrade = {
              id: `${id}-${now}`,
              timestamp: now,
              entryTime: p.openPosition.entryTime,
              holdDuration: Math.round(elapsedSec),
              strategy: id,
              side: p.openPosition.side,
              entryPrice: p.openPosition.entryPrice,
              exitPrice: btcPrice,
              size: p.openPosition.size,
              pnl,
              status: "filled",
              exitReason,
            };

            persistTrade(trade);

            p.trades = [trade, ...p.trades];
            p.balance = +(p.balance + pnl).toFixed(2);
            p.openPosition = null;

            const wins = p.trades.filter(t => t.pnl > 0).length;
            p.tradesCount = p.trades.length;
            p.winRate = p.tradesCount > 0 ? +((wins / p.tradesCount) * 100).toFixed(1) : 0;
            if (pnl > p.bestTrade) p.bestTrade = +pnl.toFixed(2);
            if (pnl < p.worstTrade) p.worstTrade = +pnl.toFixed(2);
          }
        }

        // ── EQUITY + DRAWDOWN ──
        if (p.openPosition) {
          const unrealized = calcPnl(p.openPosition.side, p.openPosition.entryPrice, btcPrice, p.openPosition.size);
          p.equity = +(p.balance + unrealized).toFixed(2);
        } else {
          p.equity = p.balance;
        }

        p.totalPnl = +(p.equity - INITIAL_BALANCE).toFixed(2);

        // Track max drawdown
        const peak = Math.max(INITIAL_BALANCE, ...p.equityCurve.map(e => e.equity), p.equity);
        const currentDD = peak - p.equity;
        if (currentDD > p.maxDrawdown) p.maxDrawdown = +currentDD.toFixed(2);

        if (tickCount.current % 3 === 0) {
          p.equityCurve = [...p.equityCurve, { time: now, equity: p.equity }].slice(-500);
        }

        next[id] = p;
      };

      processStrategy("arb_god", arbGodSignal(prices));
      processStrategy("latency_sniper", latencySniperSignal(prices));
      processStrategy("momentum_moon", momentumMoonSignal(prices));
      processStrategy("maker_chad", makerChadSignal(prices));
      processStrategy("rsi_reversal", rsiReversalSignal(prices));

      return next;
    });
  }, [btcPrice, activeStrategies]);

  const allTrades = Object.values(portfolios)
    .flatMap(p => p.trades)
    .sort((a, b) => b.timestamp - a.timestamp);

  const totalPnl = Object.values(portfolios).reduce((s, p) => s + p.totalPnl, 0);
  const totalEquity = Object.values(portfolios).reduce((s, p) => s + p.equity, 0);

  return { portfolios, allTrades, totalPnl, totalEquity };
};
