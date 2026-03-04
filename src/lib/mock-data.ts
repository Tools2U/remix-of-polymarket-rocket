// Type definitions and strategy metadata for PolyRocket-5M 🚀
// No fake data — everything is real

export interface Trade {
  id: string;
  timestamp: number;
  strategy: StrategyName;
  side: "YES" | "NO";
  price: number;
  size: number;
  pnl: number;
  status: "filled" | "pending" | "cancelled";
  market: string;
}

export type StrategyName = "arb_god" | "latency_sniper" | "momentum_moon" | "maker_chad" | "rsi_reversal";

export interface Strategy {
  id: StrategyName;
  name: string;
  emoji: string;
  description: string;
  winRate: number;
  totalPnl: number;
  tradesCount: number;
  status: "active" | "paused" | "cooldown";
}

export interface MarketData {
  btcPrice: number;
  btcDelta: number;
  volume24h: number;
  activeMarkets: number;
  latencyMs: number;
}

export const STRATEGIES: Strategy[] = [
  {
    id: "arb_god",
    name: "Sum<1 Arb God",
    emoji: "⚡",
    description: "Bidirectional mean-reversion on 5-tick SMA deviation. Buys dips, sells rips.",
    winRate: 0,
    totalPnl: 0,
    tradesCount: 0,
    status: "active",
  },
  {
    id: "latency_sniper",
    name: "Chainlink Latency Sniper",
    emoji: "🎯",
    description: "Long-only momentum burst on volume spikes with tight SL/TP.",
    winRate: 0,
    totalPnl: 0,
    tradesCount: 0,
    status: "active",
  },
  {
    id: "momentum_moon",
    name: "Binance Momentum Moon",
    emoji: "🌙",
    description: "Bidirectional breakout: buys new highs, sells new lows with range-based stops.",
    winRate: 0,
    totalPnl: 0,
    tradesCount: 0,
    status: "active",
  },
  {
    id: "maker_chad",
    name: "Maker Rebate Chad",
    emoji: "🏦",
    description: "Bollinger Band mean-reversion. Fades Z-score extremes with dynamic targets.",
    winRate: 0,
    totalPnl: 0,
    tradesCount: 0,
    status: "active",
  },
  {
    id: "rsi_reversal",
    name: "RSI Mean Reverter",
    emoji: "🔄",
    description: "Fades RSI extremes (<25/>75) with ATR-based dynamic SL/TP levels.",
    winRate: 0,
    totalPnl: 0,
    tradesCount: 0,
    status: "active",
  },
];
