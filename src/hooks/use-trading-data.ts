import { useState, useEffect, useCallback, useRef } from "react";
import {
  Trade,
  MarketData,
  Strategy,
  STRATEGIES,
  generateTrade,
} from "@/lib/mock-data";
import { supabase } from "@/integrations/supabase/client";

interface PolymarketMarket {
  id: string;
  question: string;
  slug: string;
  endDate: string;
  outcomePrices: string;
  outcomes: string;
  volume: string;
  liquidity: string;
  active: boolean;
  closed: boolean;
}

export const useTradingData = () => {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [marketData, setMarketData] = useState<MarketData>({
    btcPrice: 0,
    btcDelta: 0,
    volume24h: 0,
    activeMarkets: 0,
    latencyMs: 0,
  });
  const [strategies, setStrategies] = useState<Strategy[]>(STRATEGIES);
  const [totalPnl, setTotalPnl] = useState(0);
  const [pnlHistory, setPnlHistory] = useState<{ time: string; pnl: number }[]>([]);
  const [polymarkets, setPolymarkets] = useState<PolymarketMarket[]>([]);
  const [dataStatus, setDataStatus] = useState<"loading" | "live" | "error">("loading");
  const runningPnl = useRef(0);
  const prevBtcPrice = useRef(0);

  // Fetch real BTC price from Binance via edge function
  useEffect(() => {
    const fetchBtcPrice = async () => {
      const start = performance.now();
      try {
        const { data, error } = await supabase.functions.invoke("btc-price");
        const latency = Math.round(performance.now() - start);

        if (error) throw error;

        const price = data.price;
        const delta = prevBtcPrice.current > 0 ? price - prevBtcPrice.current : data.priceChange;
        prevBtcPrice.current = price;

        setMarketData((prev) => ({
          ...prev,
          btcPrice: price,
          btcDelta: +delta.toFixed(2),
          volume24h: data.volume24h,
          latencyMs: latency,
        }));
        setDataStatus("live");
      } catch (err) {
        console.error("BTC price fetch error:", err);
        setDataStatus("error");
      }
    };

    fetchBtcPrice();
    const interval = setInterval(fetchBtcPrice, 3000); // Poll every 3s
    return () => clearInterval(interval);
  }, []);

  // Fetch real Polymarket markets via edge function
  useEffect(() => {
    const fetchMarkets = async () => {
      try {
        const { data, error } = await supabase.functions.invoke("polymarket-markets");
        if (error) throw error;

        setPolymarkets(data.markets || []);
        setMarketData((prev) => ({
          ...prev,
          activeMarkets: data.total || 0,
        }));
      } catch (err) {
        console.error("Polymarket fetch error:", err);
      }
    };

    fetchMarkets();
    const interval = setInterval(fetchMarkets, 15000); // Poll every 15s
    return () => clearInterval(interval);
  }, []);

  // Simulate trades (strategies are still simulated since we're not placing real orders)
  useEffect(() => {
    const interval = setInterval(() => {
      const trade = generateTrade();
      // Use real Polymarket market names if available
      if (polymarkets.length > 0) {
        const randomMarket = polymarkets[Math.floor(Math.random() * polymarkets.length)];
        trade.market = randomMarket.question;
      }
      runningPnl.current += trade.pnl;

      setTrades((prev) => [trade, ...prev].slice(0, 100));
      setTotalPnl(+runningPnl.current.toFixed(2));
      setPnlHistory((prev) => {
        const now = new Date();
        const time = `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}:${now.getSeconds().toString().padStart(2, "0")}`;
        return [...prev, { time, pnl: +runningPnl.current.toFixed(2) }].slice(-60);
      });

      setStrategies((prev) =>
        prev.map((s) =>
          s.id === trade.strategy
            ? { ...s, tradesCount: s.tradesCount + 1, totalPnl: +(s.totalPnl + trade.pnl).toFixed(2) }
            : s
        )
      );
    }, 2000 + Math.random() * 2000);

    return () => clearInterval(interval);
  }, [polymarkets]);

  const toggleStrategy = useCallback((id: string) => {
    setStrategies((prev) =>
      prev.map((s) =>
        s.id === id
          ? { ...s, status: s.status === "active" ? "paused" : "active" }
          : s
      )
    );
  }, []);

  return { trades, marketData, strategies, totalPnl, pnlHistory, toggleStrategy, polymarkets, dataStatus };
};
