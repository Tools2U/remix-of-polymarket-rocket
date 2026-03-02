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
  const wsRef = useRef<WebSocket | null>(null);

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

  // Use Binance WebSocket for real-time BTC price
  useEffect(() => {
    let reconnectTimer: number | undefined;
    const connectWs = () => {
      const ws = new WebSocket('wss://stream.binance.com:9443/ws/btcusdt@ticker');
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          const price = parseFloat(data.c); // current price
          const change = parseFloat(data.p); // price change
          const volume = parseFloat(data.q); // quote volume

          if (price > 0) {
            prevBtcPrice.current = price;
            setMarketData(prev => ({
              ...prev,
              btcPrice: price,
              btcDelta: +change.toFixed(2),
              volume24h: volume,
              latencyMs: 0, // WebSocket = ~0ms
            }));
            setDataStatus("live");
          }
        } catch (_) {}
      };

      ws.onerror = () => {
        console.warn("WebSocket error, falling back to REST");
        ws.close();
      };

      ws.onclose = () => {
        // Only reconnect if not intentionally closed
        if (wsRef.current === ws) {
          reconnectTimer = window.setTimeout(connectWs, 3000);
        }
      };
    };

    connectWs();

    // Fallback: if WS doesn't deliver within 3s, use REST
    const fallbackTimer = setTimeout(async () => {
      if (prevBtcPrice.current === 0) {
        try {
          const { data, error } = await supabase.functions.invoke("btc-price");
          if (!error && data?.price) {
            prevBtcPrice.current = data.price;
            setMarketData(prev => ({
              ...prev,
              btcPrice: data.price,
              btcDelta: +(data.priceChange || 0).toFixed(2),
              volume24h: data.volume24h || 0,
              latencyMs: 0,
            }));
            setDataStatus("live");
          }
        } catch (_) {}
      }
    }, 3000);

    // Also poll every 10s as backup in case WS drops
    const pollInterval = setInterval(async () => {
      if (prevBtcPrice.current === 0 || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        try {
          const { data, error } = await supabase.functions.invoke("btc-price");
          if (!error && data?.price) {
            prevBtcPrice.current = data.price;
            setMarketData(prev => ({
              ...prev,
              btcPrice: data.price,
              btcDelta: +(data.priceChange || 0).toFixed(2),
              volume24h: data.volume24h || 0,
              latencyMs: 0,
            }));
            setDataStatus("live");
          }
        } catch (_) {}
      }
    }, 10000);

    return () => {
      clearTimeout(fallbackTimer);
      clearInterval(pollInterval);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      const ws = wsRef.current;
      wsRef.current = null;
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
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
    const interval = setInterval(fetchMarkets, 30000); // every 30s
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

  const placeOrder = useCallback(async (tokenId: string, side: "BUY" | "SELL", price: number, size: number) => {
    const { data, error } = await supabase.functions.invoke("polymarket-trade", {
      body: { action: "order", tokenId, side, price, size },
    });
    if (error) throw error;
    return data;
  }, []);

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
