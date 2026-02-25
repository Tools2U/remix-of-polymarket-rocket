import { useState, useEffect, useCallback, useRef } from "react";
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
  } | null;
  trades: PaperTrade[];
  equityCurve: { time: number; equity: number }[];
}

const INITIAL_BALANCE = 5000;
const POSITION_PCT = 0.04; // 4% per trade = ~$200

// Strategy signal generators using real price data
function arbGodSignal(prices: number[]): "BUY" | "SELL" | null {
  if (prices.length < 6) return null;
  const lookback = prices.slice(-5);
  const avg = lookback.reduce((s, p) => s + p, 0) / 5;
  const current = prices[prices.length - 1];
  const deviation = (current - avg) / avg;
  if (deviation < -0.001) return "BUY";
  if (deviation > 0.0005) return "SELL";
  return null;
}

function latencySniperSignal(prices: number[], volumes: number[]): "BUY" | "SELL" | null {
  if (prices.length < 21 || volumes.length < 21) return null;
  const avgVol = volumes.slice(-20).reduce((s, v) => s + v, 0) / 20;
  const volSpike = volumes[volumes.length - 1] > avgVol * 1.5;
  const momentum = prices[prices.length - 1] > prices[prices.length - 2] && prices[prices.length - 2] > prices[prices.length - 3];
  if (volSpike && momentum) return "BUY";
  // Exit after holding
  return null;
}

function momentumMoonSignal(prices: number[]): "BUY" | "SELL" | null {
  if (prices.length < 13) return null;
  const lookback = prices.slice(-12, -1);
  const high = Math.max(...lookback);
  const low = Math.min(...lookback);
  const current = prices[prices.length - 1];
  if (current > high) return "BUY";
  if (current < low) return "SELL";
  return null;
}

function makerChadSignal(prices: number[]): "BUY" | "SELL" | null {
  if (prices.length < 21) return null;
  const lookback = prices.slice(-20);
  const mean = lookback.reduce((s, p) => s + p, 0) / 20;
  const stdDev = Math.sqrt(lookback.reduce((s, p) => s + (p - mean) ** 2, 0) / 20);
  const current = prices[prices.length - 1];
  const zScore = (current - mean) / (stdDev || 1);
  if (zScore < -1.5) return "BUY";
  if (zScore > 1.5) return "SELL";
  return null;
}

const HOLD_LIMITS: Record<StrategyName, number> = {
  arb_god: 5,
  latency_sniper: 3,
  momentum_moon: 6,
  maker_chad: 10,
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
  const volumeHistory = useRef<number[]>([]);
  const tickCount = useRef(0);

  useEffect(() => {
    if (btcPrice <= 0) return;

    priceHistory.current.push(btcPrice);
    volumeHistory.current.push(volume24h);

    // Keep last 100 data points
    if (priceHistory.current.length > 100) priceHistory.current.shift();
    if (volumeHistory.current.length > 100) volumeHistory.current.shift();

    tickCount.current++;
    const prices = priceHistory.current;
    const volumes = volumeHistory.current;
    const now = Date.now();

    setPortfolios(prev => {
      const next = { ...prev };

      const processStrategy = (id: StrategyName, signal: "BUY" | "SELL" | null) => {
        const p = { ...next[id] };
        const posSize = Math.floor(p.balance * POSITION_PCT);

        if (!p.openPosition && signal === "BUY" && posSize > 10) {
          p.openPosition = {
            side: "YES",
            entryPrice: btcPrice,
            entryTime: now,
            size: posSize,
          };
        } else if (!p.openPosition && signal === "SELL" && posSize > 10 && (id === "momentum_moon" || id === "maker_chad")) {
          p.openPosition = {
            side: "NO",
            entryPrice: btcPrice,
            entryTime: now,
            size: posSize,
          };
        } else if (p.openPosition) {
          const holdTicks = tickCount.current - Math.floor((now - p.openPosition.entryTime) / 3000);
          const elapsed = (now - p.openPosition.entryTime) / 1000;
          const holdLimit = HOLD_LIMITS[id] * 3; // each tick ~3s, so holdLimit * 3 ticks

          const shouldExit =
            elapsed > holdLimit * 3 ||
            (signal === "SELL" && p.openPosition.side === "YES") ||
            (signal === "BUY" && p.openPosition.side === "NO");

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
            p.totalPnl = +(p.balance - INITIAL_BALANCE).toFixed(2);
          }
        }

        // Calculate equity including unrealized PnL
        if (p.openPosition) {
          const unrealizedPct = p.openPosition.side === "YES"
            ? (btcPrice - p.openPosition.entryPrice) / p.openPosition.entryPrice
            : (p.openPosition.entryPrice - btcPrice) / p.openPosition.entryPrice;
          p.equity = +(p.balance + unrealizedPct * p.openPosition.size).toFixed(2);
        } else {
          p.equity = p.balance;
        }

        p.totalPnl = +(p.equity - INITIAL_BALANCE).toFixed(2);

        // Add equity curve point every 5 ticks
        if (tickCount.current % 5 === 0) {
          p.equityCurve = [...p.equityCurve, { time: now, equity: p.equity }].slice(-200);
        }

        next[id] = p;
      };

      processStrategy("arb_god", arbGodSignal(prices));
      processStrategy("latency_sniper", latencySniperSignal(prices, volumes));
      processStrategy("momentum_moon", momentumMoonSignal(prices));
      processStrategy("maker_chad", makerChadSignal(prices));

      return next;
    });
  }, [btcPrice, volume24h]);

  const allTrades = Object.values(portfolios)
    .flatMap(p => p.trades)
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 50);

  const totalPnl = Object.values(portfolios).reduce((s, p) => s + p.totalPnl, 0);
  const totalEquity = Object.values(portfolios).reduce((s, p) => s + p.equity, 0);

  return { portfolios, allTrades, totalPnl, totalEquity };
};

