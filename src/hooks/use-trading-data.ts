import { useState, useEffect, useCallback, useRef } from "react";
import {
  MarketData,
  Strategy,
  STRATEGIES,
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
  const [marketData, setMarketData] = useState<MarketData>({
    btcPrice: 0,
    btcDelta: 0,
    volume24h: 0,
    activeMarkets: 0,
    latencyMs: 0,
  });
  const [strategies, setStrategies] = useState<Strategy[]>(STRATEGIES);
  const [polymarkets, setPolymarkets] = useState<PolymarketMarket[]>([]);
  const [dataStatus, setDataStatus] = useState<"loading" | "live" | "error">("loading");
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
    const interval = setInterval(fetchBtcPrice, 3000);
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
    const interval = setInterval(fetchMarkets, 15000);
    return () => clearInterval(interval);
  }, []);

  const toggleStrategy = useCallback((id: string) => {
    setStrategies((prev) =>
      prev.map((s) =>
        s.id === id
          ? { ...s, status: s.status === "active" ? "paused" : "active" }
          : s
      )
    );
  }, []);

  return { marketData, strategies, toggleStrategy, polymarkets, dataStatus };
};
