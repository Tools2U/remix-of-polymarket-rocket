import { type MarketData } from "@/lib/mock-data";
import { motion } from "framer-motion";

interface TopBarProps {
  marketData: MarketData;
  totalPnl: number;
  totalEquity: number;
  totalTrades: number;
  dataStatus?: "loading" | "live" | "error";
  aiState?: { signal: "BUY" | "SELL" | "HOLD"; confidence: number; reason: string; timestamp: number };
}

function formatVolume(v: number): string {
  if (v >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(0)}K`;
  return v.toFixed(0);
}

const TopBar = ({ marketData, totalPnl, totalEquity, totalTrades, dataStatus = "loading", aiState }: TopBarProps) => {
  const pnlColor = totalPnl >= 0 ? "text-[hsl(var(--profit))]" : "text-[hsl(var(--loss))]";
  const deltaColor = marketData.btcDelta >= 0 ? "text-[hsl(var(--profit))]" : "text-[hsl(var(--loss))]";

  const aiAgeSec = aiState && aiState.timestamp > 0 ? Math.round((Date.now() - aiState.timestamp) / 1000) : null;
  const aiActive = aiState && aiState.timestamp > 0 && aiAgeSec! < 180;
  const aiColor = !aiActive
    ? "text-muted-foreground border-border"
    : aiState!.signal === "BUY"
    ? "text-[hsl(var(--profit))] border-[hsl(var(--profit))]"
    : aiState!.signal === "SELL"
    ? "text-[hsl(var(--loss))] border-[hsl(var(--loss))]"
    : "text-[hsl(var(--warning))] border-[hsl(var(--warning))]";

  return (
    <header className="border-b border-border bg-card/80 backdrop-blur-sm px-4 md:px-6 py-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        {/* Logo */}
        <div className="flex items-center gap-3">
          <motion.span
            className="text-2xl"
            animate={{ y: [0, -6, 0], rotate: [-5, 5, -5] }}
            transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
          >
            🚀
          </motion.span>
          <h1 className="text-lg md:text-xl font-bold terminal-glow text-primary font-[Space_Grotesk]">
            PolyRocket-8M
          </h1>
          <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded font-mono hidden sm:inline">
            v8.0 · 8 STG + AI
          </span>
        </div>

        {/* Market Ticker */}
        <div className="flex items-center gap-4 md:gap-6 text-xs md:text-sm font-mono flex-wrap">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">BTC</span>
            <span className="text-foreground font-bold text-base">
              {marketData.btcPrice > 0 ? `$${marketData.btcPrice.toLocaleString()}` : "—"}
            </span>
            {marketData.btcPrice > 0 && (
              <span className={deltaColor}>
                {marketData.btcDelta >= 0 ? "▲" : "▼"} ${Math.abs(marketData.btcDelta).toFixed(2)}
              </span>
            )}
          </div>

          {marketData.volume24h > 0 && (
            <div className="flex items-center gap-2 hidden lg:flex">
              <span className="text-muted-foreground">24h Vol</span>
              <span className="text-foreground font-bold">${formatVolume(marketData.volume24h)}</span>
            </div>
          )}

          <div className="flex items-center gap-2 hidden md:flex">
            <span className="text-muted-foreground">Equity</span>
            <span className="text-foreground font-bold">${totalEquity.toLocaleString()}</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">PnL</span>
            <motion.span
              key={totalPnl.toFixed(2)}
              className={`font-bold text-base ${pnlColor}`}
              initial={{ scale: 1.3 }}
              animate={{ scale: 1 }}
              transition={{ duration: 0.2 }}
            >
              {totalPnl >= 0 ? "+" : ""}${totalPnl.toFixed(2)}
            </motion.span>
          </div>

          <div className="flex items-center gap-2 hidden lg:flex">
            <span className="text-muted-foreground">Trades</span>
            <span className="text-foreground font-bold">{totalTrades}</span>
          </div>

          {/* Kronos AI live status */}
          <motion.div
            key={`${aiState?.signal}-${aiState?.confidence}`}
            initial={{ scale: 0.95, opacity: 0.6 }}
            animate={{ scale: 1, opacity: 1 }}
            className={`flex items-center gap-1.5 px-2 py-1 rounded border ${aiColor} bg-card/40`}
            title={aiState?.reason || "Kronos AI status"}
          >
            <span className="text-[10px] uppercase opacity-70">AI</span>
            <span className="text-xs font-bold">
              {aiActive ? aiState!.signal : "WARMING"}
            </span>
            {aiActive && (
              <span className="text-[10px] font-mono opacity-80">{aiState!.confidence}%</span>
            )}
          </motion.div>
        </div>

        {/* Status */}
        <div className="flex items-center gap-2">
          <div className={`w-2 h-2 rounded-full ${
            dataStatus === "live" ? "bg-[hsl(var(--profit))]" :
            dataStatus === "error" ? "bg-[hsl(var(--loss))]" :
            "bg-[hsl(var(--warning))]"
          }`} style={dataStatus === "live" ? { animation: "pulse-green 2s infinite" } : undefined} />
          <span className="text-xs text-muted-foreground hidden sm:inline">
            {dataStatus === "live" ? "LIVE" : dataStatus === "error" ? "ERROR" : "CONNECTING"}
          </span>
        </div>
      </div>
    </header>
  );
};

export default TopBar;
