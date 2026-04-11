// Type definitions and strategy metadata for PolyRocket-7M 🚀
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

export type StrategyName = "arb_god" | "latency_sniper" | "momentum_moon" | "maker_chad" | "rsi_reversal" | "vwap_reclaim" | "ema_crossover" | "kronos_ai";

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
    description: "Mean-reversion on SMA deviation with 1:2.5 R:R. Filters noise with volatility gate.",
    winRate: 0,
    totalPnl: 0,
    tradesCount: 0,
    status: "active",
  },
  {
    id: "latency_sniper",
    name: "Chainlink Latency Sniper",
    emoji: "🎯",
    description: "Momentum burst with volume & acceleration confirmation. 1:2 R:R, tight exits.",
    winRate: 0,
    totalPnl: 0,
    tradesCount: 0,
    status: "active",
  },
  {
    id: "momentum_moon",
    name: "Binance Momentum Moon",
    emoji: "🌙",
    description: "Channel breakout with range expansion filter. Rides trend with 1:2 R:R.",
    winRate: 0,
    totalPnl: 0,
    tradesCount: 0,
    status: "active",
  },
  {
    id: "maker_chad",
    name: "Maker Rebate Chad",
    emoji: "🏦",
    description: "Bollinger reversion at Z>2.0 extremes. Targets mid-band with tight risk.",
    winRate: 0,
    totalPnl: 0,
    tradesCount: 0,
    status: "active",
  },
  {
    id: "rsi_reversal",
    name: "RSI Mean Reverter",
    emoji: "🔄",
    description: "RSI extremes (<20/>80) with ATR stops. High selectivity, 1:2 R:R.",
    winRate: 0,
    totalPnl: 0,
    tradesCount: 0,
    status: "active",
  },
  {
    id: "vwap_reclaim",
    name: "VWAP Reclaim Alpha",
    emoji: "📊",
    description: "Buys reclaims of volume-weighted average after extended dips. Trend-aligned entries only.",
    winRate: 0,
    totalPnl: 0,
    tradesCount: 0,
    status: "active",
  },
  {
    id: "ema_crossover",
    name: "EMA Trend Surfer",
    emoji: "🏄",
    description: "EMA 8/21 crossover with momentum confirmation. Rides macro trends with trailing logic.",
    winRate: 0,
    totalPnl: 0,
    tradesCount: 0,
    status: "active",
  },
  {
    id: "kronos_ai",
    name: "Kronos AI Oracle",
    emoji: "🧠",
    description: "AI-powered prediction using Kronos-inspired foundation model analysis. Confirms all signals + trades autonomously.",
    winRate: 0,
    totalPnl: 0,
    tradesCount: 0,
    status: "active",
  },
];
