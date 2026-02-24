import { useState, useEffect, useCallback, useRef } from "react";
import { MarketData, Strategy, STRATEGIES } from "@/lib/mock-data";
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
  const [apiStatus, setApiStatus] = useState<"checking" | "connected" | "awaiting_keys" | "error">("checking");
  const prevBtcPrice = useRef(0);

  // Check API key status on mount
  useEffect(() => {
    const checkApiKeys = async () => {
      try {
        const { data, error } = await supabase.functions.invoke("polymarket-trade", {
          body: { action: "check" },
        });
        if (error) throw error;
        if (data.status === "awaiting_keys") {
          setApiStatus("awaiting_keys");
        } else if (data.status === "connected") {
          setApiStatus("connected");
          // Activate all strategies when API keys are valid
          setStrategies(prev => prev.map(s => ({ ...s, status: "active" as const })));
        } else {
          setApiStatus("error");
        }
      } catch (err) {
        console.error("API key check error:", err);
        setApiStatus("awaiting_keys");
      }
    };
    checkApiKeys();
  }, []);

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

        setMarketData(prev => ({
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

  // Fetch real Polymarket markets
  useEffect(() => {
    const fetchMarkets = async () => {
      try {
        const { data, error } = await supabase.functions.invoke("polymarket-markets");
        if (error) throw error;

        setPolymarkets(data.markets || []);
        setMarketData(prev => ({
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
    setStrategies(prev =>
      prev.map(s =>
        s.id === id
          ? { ...s, status: s.status === "active" ? "paused" : "active" }
          : s
      )
    );
  }, []);

  // Place a real order via the polymarket-trade edge function
  const placeOrder = useCallback(async (tokenId: string, side: "BUY" | "SELL", price: number, size: number) => {
    const { data, error } = await supabase.functions.invoke("polymarket-trade", {
      body: { action: "order", tokenId, side, price, size },
    });
    if (error) throw error;
    return data;
  }, []);

  // Get order book for a market
  const getOrderBook = useCallback(async (tokenId: string) => {
    const { data, error } = await supabase.functions.invoke("polymarket-trade", {
      body: { action: "orderbook", tokenId },
    });
    if (error) throw error;
    return data;
  }, []);

  return {
    marketData,
    strategies,
    toggleStrategy,
    polymarkets,
    dataStatus,
    apiStatus,
    placeOrder,
    getOrderBook,
  };
};
