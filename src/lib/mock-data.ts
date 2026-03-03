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
    description: "Buy both sides when ask_yes + ask_no < 0.995. Free money glitch.",
    winRate: 0,
    totalPnl: 0,
    tradesCount: 0,
    status: "paused",
  },
  {
    id: "latency_sniper",
    name: "Chainlink Latency Sniper",
    emoji: "🎯",
    description: "Frontrun obvious resolution in last 10s via Chainlink feed.",
    winRate: 0,
    totalPnl: 0,
    tradesCount: 0,
    status: "paused",
  },
  {
    id: "momentum_moon",
    name: "Binance Momentum Moon",
    emoji: "🌙",
    description: "Ride the first 60s candle delta into the last minute. Moon math.",
    winRate: 0,
    totalPnl: 0,
    tradesCount: 0,
    status: "paused",
  },
  {
    id: "maker_chad",
    name: "Maker Rebate Chad",
    emoji: "🏦",
    description: "Post tight limits, collect 20% taker rebates, rebalance inventory.",
    winRate: 0,
    totalPnl: 0,
    tradesCount: 0,
    status: "paused",
  },
  {
    id: "rsi_reversal",
    name: "RSI Mean Reverter",
    emoji: "🔄",
    description: "Fade RSI extremes with dynamic SL/TP based on ATR volatility.",
    winRate: 0,
    totalPnl: 0,
    tradesCount: 0,
    status: "paused",
  },
];
