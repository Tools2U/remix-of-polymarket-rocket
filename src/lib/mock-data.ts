// Mock data engine for PolyRocket-5M 🚀
// This is why we eat tendies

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

export type StrategyName = "arb_god" | "latency_sniper" | "momentum_moon" | "maker_chad";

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

const DAD_JOKES = [
  "Why did the Bitcoin go to therapy? Too many forks in the road.",
  "I told my wife I made money on Polymarket. She said 'Prove it.' I showed her my PnL. She filed for divorce.",
  "What's a crypto trader's favorite dance? The moon-walk.",
  "I don't always trade 5-minute markets, but when I do, I go brrr.",
  "Why do crypto traders make bad comedians? Their timing is always off by one block.",
  "My portfolio is like my diet — mostly red with occasional green candles.",
  "What did Bitcoin say to the altcoin? You're not even in my league, ser.",
  "I asked my trading bot for advice. It said 'Have you tried turning me off and on again?'",
];

export const getRandomDadJoke = (): string =>
  DAD_JOKES[Math.floor(Math.random() * DAD_JOKES.length)];

export const STRATEGIES: Strategy[] = [
  {
    id: "arb_god",
    name: "Sum<1 Arb God",
    emoji: "⚡",
    description: "Buy both sides when ask_yes + ask_no < 0.995. Free money glitch.",
    winRate: 94.2,
    totalPnl: 4206.9,
    tradesCount: 312,
    status: "active",
  },
  {
    id: "latency_sniper",
    name: "Chainlink Latency Sniper",
    emoji: "🎯",
    description: "Frontrun obvious resolution in last 10s via Chainlink feed.",
    winRate: 78.5,
    totalPnl: 1337.42,
    tradesCount: 189,
    status: "active",
  },
  {
    id: "momentum_moon",
    name: "Binance Momentum Moon",
    emoji: "🌙",
    description: "Ride the first 60s candle delta into the last minute. Moon math.",
    winRate: 62.1,
    totalPnl: 869.0,
    tradesCount: 421,
    status: "cooldown",
  },
  {
    id: "maker_chad",
    name: "Maker Rebate Chad",
    emoji: "🏦",
    description: "Post tight limits, collect 20% taker rebates, rebalance inventory.",
    winRate: 88.7,
    totalPnl: 2100.33,
    tradesCount: 1042,
    status: "active",
  },
];

const MARKETS = [
  "BTC Up/Down 5min #4206",
  "BTC Up/Down 5min #4207",
  "BTC Up/Down 5min #4208",
  "BTC Up/Down 5min #4209",
  "BTC Up/Down 5min #4210",
];

let tradeCounter = 0;

export const generateTrade = (): Trade => {
  tradeCounter++;
  const strategy = STRATEGIES[Math.floor(Math.random() * STRATEGIES.length)];
  const side = Math.random() > 0.5 ? "YES" : "NO";
  const price = +(0.4 + Math.random() * 0.2).toFixed(3);
  const size = Math.floor(50 + Math.random() * 450);
  const pnl = +((Math.random() - 0.35) * size * 0.1).toFixed(2);

  return {
    id: `TX-${tradeCounter.toString().padStart(5, "0")}`,
    timestamp: Date.now(),
    strategy: strategy.id,
    side,
    price,
    size,
    pnl,
    status: "filled",
    market: MARKETS[Math.floor(Math.random() * MARKETS.length)],
  };
};

export const generateMarketData = (prev?: MarketData): MarketData => {
  const base = prev?.btcPrice ?? 107420.69;
  const delta = (Math.random() - 0.48) * 150;
  return {
    btcPrice: +(base + delta).toFixed(2),
    btcDelta: +delta.toFixed(2),
    volume24h: 42_000_000_000 + Math.random() * 5_000_000_000,
    activeMarkets: 3 + Math.floor(Math.random() * 4),
    latencyMs: Math.floor(12 + Math.random() * 35),
  };
};
