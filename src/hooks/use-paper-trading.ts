import { useState, useEffect, useRef } from "react";
import { type StrategyName } from "@/lib/mock-data";
import { supabase } from "@/integrations/supabase/client";
import {
  arbGodSignal, latencySniperSignal, momentumMoonSignal,
  makerChadSignal, rsiReversalSignal, vwapReclaimSignal, emaCrossoverSignal,
} from "@/lib/strategies";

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
  exitReason?: "sl" | "tp" | "timeout" | "signal" | "trailing";
  entryTime: number;
  holdDuration: number;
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
  profitFactor: number;
  openPosition: {
    side: "YES" | "NO";
    entryPrice: number;
    entryTime: number;
    size: number;
    stopLoss: number;
    takeProfit: number;
    trailingStop: number | null; // Dynamic trailing SL
    bestPrice: number; // Best price seen while in trade
  } | null;
  lastExitTime: number;
  trades: PaperTrade[];
  equityCurve: { time: number; equity: number }[];
  peakEquity: number;
}

const INITIAL_BALANCE = 10000;
const POSITION_PCT = 0.15; // 15% per trade — conservative but meaningful
const STRATEGIES: StrategyName[] = ["arb_god", "latency_sniper", "momentum_moon", "maker_chad", "rsi_reversal", "vwap_reclaim", "ema_crossover", "kronos_ai"];

// Minimum cooldown between trades per strategy (ms)
// Longer cooldowns = fewer trades = higher quality
const MIN_COOLDOWN_MS: Record<StrategyName, number> = {
  arb_god: 120000,       // 2 min
  latency_sniper: 90000, // 1.5 min
  momentum_moon: 180000, // 3 min
  maker_chad: 180000,    // 3 min
  rsi_reversal: 300000,  // 5 min — very selective
  vwap_reclaim: 180000,  // 3 min
  ema_crossover: 300000, // 5 min — macro signals
  kronos_ai: 120000,     // 2 min
};

// Maximum hold time per strategy (seconds)
const MAX_HOLD_SEC: Record<StrategyName, number> = {
  arb_god: 600,          // 10 min
  latency_sniper: 300,   // 5 min
  momentum_moon: 900,    // 15 min
  maker_chad: 900,       // 15 min
  rsi_reversal: 1200,    // 20 min
  vwap_reclaim: 900,     // 15 min
  ema_crossover: 1800,   // 30 min
  kronos_ai: 1200,       // 20 min
};

// Trailing stop config: activates after price moves X% in favor
const TRAILING_ACTIVATION_PCT = 0.003; // 0.3% profit to activate trailing
const TRAILING_DISTANCE_PCT = 0.002;   // Trail by 0.2%

const CAN_SHORT: Record<StrategyName, boolean> = {
  arb_god: true,
  latency_sniper: false,
  momentum_moon: true,
  maker_chad: true,
  rsi_reversal: true,
  vwap_reclaim: true,
  ema_crossover: true,
  kronos_ai: true,
};

const SIGNAL_FN: Record<StrategyName, (prices: number[]) => { action: "BUY" | "SELL" | null; sl: number; tp: number }> = {
  arb_god: arbGodSignal,
  latency_sniper: latencySniperSignal,
  momentum_moon: momentumMoonSignal,
  maker_chad: makerChadSignal,
  rsi_reversal: rsiReversalSignal,
  vwap_reclaim: vwapReclaimSignal,
  ema_crossover: emaCrossoverSignal,
  kronos_ai: () => ({ action: null, sl: 0, tp: 0 }),
};

function calcPnl(side: "YES" | "NO", entry: number, exit: number, size: number): number {
  const pct = side === "YES"
    ? (exit - entry) / entry
    : (entry - exit) / entry;
  return +(pct * size).toFixed(2);
}

function calcProfitFactor(trades: PaperTrade[]): number {
  const grossWins = trades.filter(t => t.pnl > 0).reduce((s, t) => s + t.pnl, 0);
  const grossLosses = Math.abs(trades.filter(t => t.pnl <= 0).reduce((s, t) => s + t.pnl, 0));
  if (grossLosses === 0) return grossWins > 0 ? 999 : 0;
  return +(grossWins / grossLosses).toFixed(2);
}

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
    profitFactor: 0,
    openPosition: null,
    lastExitTime: 0,
    trades: [],
    equityCurve: [],
    peakEquity: INITIAL_BALANCE,
  };
}

function updatePortfolioStats(p: PaperPortfolio): void {
  const wins = p.trades.filter(t => t.pnl > 0);
  p.tradesCount = p.trades.length;
  p.winRate = p.tradesCount > 0 ? +((wins.length / p.tradesCount) * 100).toFixed(1) : 0;
  p.totalPnl = +(p.equity - INITIAL_BALANCE).toFixed(2);
  p.profitFactor = calcProfitFactor(p.trades);
  if (p.tradesCount > 0) {
    const pnls = p.trades.map(t => t.pnl);
    p.bestTrade = +Math.max(...pnls).toFixed(2);
    p.worstTrade = +Math.min(...pnls).toFixed(2);
  }
}

export const usePaperTrading = (btcPrice: number, volume24h: number, activeStrategies?: Set<StrategyName>) => {
  const [portfolios, setPortfolios] = useState<Record<StrategyName, PaperPortfolio>>(() => {
    const initial: Record<string, PaperPortfolio> = {};
    for (const s of STRATEGIES) initial[s] = createEmptyPortfolio(s);
    return initial as Record<StrategyName, PaperPortfolio>;
  });

  // Sample prices every 3 seconds to reduce tick noise
  const priceHistory = useRef<number[]>([]);
  const lastSampleTime = useRef(0);
  const tickCount = useRef(0);
  const hasLoadedHistory = useRef(false);
  
  // AI prediction state
  const aiSignal = useRef<{ signal: "BUY" | "SELL" | "HOLD"; confidence: number; timestamp: number }>({
    signal: "HOLD", confidence: 0, timestamp: 0,
  });
  const aiCallInFlight = useRef(false);

  const [aiState, setAiState] = useState<{ signal: "BUY" | "SELL" | "HOLD"; confidence: number; reason: string; timestamp: number }>({
    signal: "HOLD", confidence: 0, reason: "Initializing", timestamp: 0,
  });

  // Poll AI prediction every 30s for fresher signals
  useEffect(() => {
    const fetchAI = async () => {
      if (aiCallInFlight.current) return;
      const prices = priceHistory.current;
      if (prices.length < 20) return;

      aiCallInFlight.current = true;
      try {
        const { data, error } = await supabase.functions.invoke("ai-predict", {
          body: { prices: prices.slice(-60), strategy: "ensemble" },
        });
        if (!error && data) {
          const next = {
            signal: (data.signal || "HOLD") as "BUY" | "SELL" | "HOLD",
            confidence: Number(data.confidence) || 0,
            reason: String(data.reason || ""),
            timestamp: Date.now(),
          };
          aiSignal.current = next;
          setAiState(next);
        }
      } catch (e) {
        console.warn("AI predict error:", e);
      } finally {
        aiCallInFlight.current = false;
      }
    };
    fetchAI();
    const interval = setInterval(fetchAI, 30000);
    return () => clearInterval(interval);
  }, []);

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
            for (const t of stratTrades) {
              const pnl = Number(t.pnl);
              balance = +(balance + pnl).toFixed(2);
              if (balance > peak) peak = balance;
              const dd = peak - balance;
              if (dd > maxDD) maxDD = dd;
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
            p.peakEquity = peak;
            p.maxDrawdown = +maxDD.toFixed(2);
            updatePortfolioStats(p);
            next[s] = p;
          }
          return next;
        });
      });
  }, []);

  useEffect(() => {
    if (btcPrice <= 0) return;

    const now = Date.now();

    // Sample price every 3 seconds to reduce noise in signal calculations
    if (now - lastSampleTime.current >= 3000 || priceHistory.current.length === 0) {
      const lastPrice = priceHistory.current[priceHistory.current.length - 1];
      if (lastPrice !== btcPrice) {
        priceHistory.current.push(btcPrice);
        if (priceHistory.current.length > 300) priceHistory.current.shift();
        lastSampleTime.current = now;
      }
    }

    tickCount.current++;
    const prices = priceHistory.current;

    // Need minimum price history before trading
    if (prices.length < 30) return;

    setPortfolios(prev => {
      const next = { ...prev };

      for (const id of STRATEGIES) {
        const isAiStrategy = id === "kronos_ai";
        
        // Only run signal computation every 5 ticks to reduce noise
        let signal = { action: null as "BUY" | "SELL" | null, sl: 0, tp: 0 };
        if (tickCount.current % 5 === 0 || prev[id].openPosition) {
          signal = isAiStrategy 
            ? { action: null, sl: 0, tp: 0 }
            : SIGNAL_FN[id](prices);
        }

        // Kronos AI: use cached AI prediction
        if (isAiStrategy) {
          const ai = aiSignal.current;
          const aiAge = now - ai.timestamp;
          if (ai.signal !== "HOLD" && ai.confidence >= 60 && aiAge < 120000) {
            // Compute ATR from sampled prices (more stable)
            let currentATR = btcPrice * 0.002; // fallback
            if (prices.length > 50) {
              let sum = 0;
              for (let i = prices.length - 50; i < prices.length - 1; i++) {
                sum += Math.abs(prices[i + 1] - prices[i]);
              }
              currentATR = sum / 49;
            }
            signal.action = ai.signal;
            signal.sl = ai.signal === "BUY" ? btcPrice - currentATR * 2.0 : btcPrice + currentATR * 2.0;
            signal.tp = ai.signal === "BUY" ? btcPrice + currentATR * 4.0 : btcPrice - currentATR * 4.0;
          }
        }

        // Skip if strategy is paused
        if (activeStrategies && !activeStrategies.has(id)) {
          next[id] = { ...next[id] };
          const p = next[id];
          if (p.openPosition) {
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
            p.lastExitTime = now;
            p.equity = p.balance;
            updatePortfolioStats(p);
          }
          continue;
        }

        const p = { ...next[id] };
        const posSize = Math.floor(p.balance * POSITION_PCT);

        // ── ENTRY ──
        if (!p.openPosition && signal.action && posSize > 10) {
          const cooldown = MIN_COOLDOWN_MS[id];
          if (now - p.lastExitTime < cooldown) {
            // Cooldown not elapsed
          } else {
            // AI GATE: require AI agreement for non-AI strategies
            const ai = aiSignal.current;
            const aiAge = now - ai.timestamp;
            const aiStale = aiAge > 120000;
            let aiApproves = true;
            
            if (!isAiStrategy && !aiStale && ai.confidence >= 40) {
              if (signal.action === "BUY" && ai.signal === "SELL") aiApproves = false;
              if (signal.action === "SELL" && ai.signal === "BUY") aiApproves = false;
            }

            if (aiApproves) {
              const side: "YES" | "NO" = signal.action === "BUY" ? "YES" : "NO";
              if (side === "NO" && !CAN_SHORT[id]) {
                // Long-only strategy, skip SELL signals
              } else {
                p.openPosition = {
                  side,
                  entryPrice: btcPrice,
                  entryTime: now,
                  size: posSize,
                  stopLoss: signal.sl,
                  takeProfit: signal.tp,
                  trailingStop: null,
                  bestPrice: btcPrice,
                };
              }
            }
          }
        }

        // ── MANAGE OPEN POSITION (trailing stop + exit checks) ──
        if (p.openPosition) {
          const pos = p.openPosition;
          const elapsedSec = (now - pos.entryTime) / 1000;
          const maxHold = MAX_HOLD_SEC[id];

          // Update best price and trailing stop
          if (pos.side === "YES") {
            if (btcPrice > pos.bestPrice) {
              pos.bestPrice = btcPrice;
              // Activate trailing stop once in sufficient profit
              const profitPct = (btcPrice - pos.entryPrice) / pos.entryPrice;
              if (profitPct >= TRAILING_ACTIVATION_PCT) {
                const newTrail = btcPrice * (1 - TRAILING_DISTANCE_PCT);
                if (!pos.trailingStop || newTrail > pos.trailingStop) {
                  pos.trailingStop = newTrail;
                }
              }
            }
          } else {
            if (btcPrice < pos.bestPrice) {
              pos.bestPrice = btcPrice;
              const profitPct = (pos.entryPrice - btcPrice) / pos.entryPrice;
              if (profitPct >= TRAILING_ACTIVATION_PCT) {
                const newTrail = btcPrice * (1 + TRAILING_DISTANCE_PCT);
                if (!pos.trailingStop || newTrail < pos.trailingStop) {
                  pos.trailingStop = newTrail;
                }
              }
            }
          }

          // Check exit conditions
          const hitSL = pos.side === "YES"
            ? btcPrice <= pos.stopLoss
            : btcPrice >= pos.stopLoss;
          const hitTP = pos.side === "YES"
            ? btcPrice >= pos.takeProfit
            : btcPrice <= pos.takeProfit;
          const hitTrailing = pos.trailingStop
            ? (pos.side === "YES" ? btcPrice <= pos.trailingStop : btcPrice >= pos.trailingStop)
            : false;

          let exitReason: PaperTrade["exitReason"] | null = null;
          if (hitSL) exitReason = "sl";
          else if (hitTP) exitReason = "tp";
          else if (hitTrailing) exitReason = "trailing";
          else if (elapsedSec > maxHold) exitReason = "timeout";

          if (exitReason) {
            const pnl = calcPnl(pos.side, pos.entryPrice, btcPrice, pos.size);
            const trade: PaperTrade = {
              id: `${id}-${now}`,
              timestamp: now,
              entryTime: pos.entryTime,
              holdDuration: Math.round(elapsedSec),
              strategy: id,
              side: pos.side,
              entryPrice: pos.entryPrice,
              exitPrice: btcPrice,
              size: pos.size,
              pnl,
              status: "filled",
              exitReason,
            };
            persistTrade(trade);
            p.trades = [trade, ...p.trades];
            p.balance = +(p.balance + pnl).toFixed(2);
            p.openPosition = null;
            p.lastExitTime = now;
          }
        }

        // ── EQUITY + DRAWDOWN ──
        if (p.openPosition) {
          const unrealized = calcPnl(p.openPosition.side, p.openPosition.entryPrice, btcPrice, p.openPosition.size);
          p.equity = +(p.balance + unrealized).toFixed(2);
        } else {
          p.equity = p.balance;
        }

        if (p.equity > p.peakEquity) p.peakEquity = p.equity;
        const currentDD = p.peakEquity - p.equity;
        if (currentDD > p.maxDrawdown) p.maxDrawdown = +currentDD.toFixed(2);

        updatePortfolioStats(p);

        if (tickCount.current % 5 === 0) {
          p.equityCurve = [...p.equityCurve, { time: now, equity: p.equity }].slice(-500);
        }

        next[id] = p;
      }

      return next;
    });
  }, [btcPrice, activeStrategies]);

  const allTrades = Object.values(portfolios)
    .flatMap(p => p.trades)
    .sort((a, b) => b.timestamp - a.timestamp);

  const totalPnl = Object.values(portfolios).reduce((s, p) => s + p.totalPnl, 0);
  const totalEquity = Object.values(portfolios).reduce((s, p) => s + p.equity, 0);

  return { portfolios, allTrades, totalPnl, totalEquity, aiState };
};
