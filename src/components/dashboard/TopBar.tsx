import { type MarketData } from "@/lib/mock-data";
import { motion } from "framer-motion";

interface TopBarProps {
  marketData: MarketData;
  totalPnl: number;
}

const TopBar = ({ marketData, totalPnl }: TopBarProps) => {
  const pnlColor = totalPnl >= 0 ? "text-[hsl(var(--profit))]" : "text-[hsl(var(--loss))]";
  const deltaColor = marketData.btcDelta >= 0 ? "text-[hsl(var(--profit))]" : "text-[hsl(var(--loss))]";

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
            PolyRocket-5M
          </h1>
          <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded font-mono hidden sm:inline">
            v4.20.69
          </span>
        </div>

        {/* Market Ticker */}
        <div className="flex items-center gap-4 md:gap-8 text-xs md:text-sm font-mono flex-wrap">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">BTC</span>
            <span className="text-foreground font-semibold">
              ${marketData.btcPrice.toLocaleString()}
            </span>
            <span className={deltaColor}>
              {marketData.btcDelta >= 0 ? "▲" : "▼"} ${Math.abs(marketData.btcDelta).toFixed(2)}
            </span>
          </div>

          <div className="flex items-center gap-2 hidden md:flex">
            <span className="text-muted-foreground">Markets</span>
            <span className="text-foreground">{marketData.activeMarkets}</span>
          </div>

          <div className="flex items-center gap-2 hidden lg:flex">
            <span className="text-muted-foreground">Latency</span>
            <span className={marketData.latencyMs < 30 ? "text-[hsl(var(--profit))]" : "text-[hsl(var(--warning))]"}>
              {marketData.latencyMs}ms
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">PnL</span>
            <motion.span
              key={totalPnl.toFixed(2)}
              className={`font-bold ${pnlColor}`}
              initial={{ scale: 1.3 }}
              animate={{ scale: 1 }}
              transition={{ duration: 0.2 }}
            >
              {totalPnl >= 0 ? "+" : ""}${totalPnl.toFixed(2)}
            </motion.span>
          </div>
        </div>

        {/* Status */}
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-[hsl(var(--profit))]" style={{ animation: "pulse-green 2s infinite" }} />
          <span className="text-xs text-muted-foreground hidden sm:inline">LIVE — REAL DATA</span>
        </div>
      </div>
    </header>
  );
};

export default TopBar;
