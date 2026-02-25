import { forwardRef } from "react";
import { type Strategy } from "@/lib/mock-data";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";

interface StrategyCardProps {
  strategy: Strategy;
  onToggle: (id: string) => void;
}

const statusColors: Record<Strategy["status"], string> = {
  active: "bg-[hsl(var(--profit))]",
  paused: "bg-[hsl(var(--loss))]",
  cooldown: "bg-[hsl(var(--warning))]",
};

const StrategyCard = forwardRef<HTMLDivElement, StrategyCardProps>(({ strategy, onToggle }, ref) => {
  const pnlColor = strategy.totalPnl >= 0 ? "text-[hsl(var(--profit))]" : "text-[hsl(var(--loss))]";

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-lg border border-border bg-card p-4 card-glow relative overflow-hidden"
    >
      {/* Scanline overlay */}
      <div className="absolute inset-0 scanline" />

      <div className="relative z-10">
        {/* Header */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="text-xl">{strategy.emoji}</span>
            <h3 className="text-sm font-semibold text-foreground font-[Space_Grotesk]">
              {strategy.name}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full ${statusColors[strategy.status]}`} />
            <span className="text-[10px] uppercase text-muted-foreground">{strategy.status}</span>
          </div>
        </div>

        {/* Description */}
        <p className="text-xs text-muted-foreground mb-4 leading-relaxed">
          {strategy.description}
        </p>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-2 mb-3">
          <div>
            <div className="text-[10px] text-muted-foreground uppercase">Win Rate</div>
            <div className="text-sm font-bold text-[hsl(var(--profit))]">{strategy.winRate}%</div>
          </div>
          <div>
            <div className="text-[10px] text-muted-foreground uppercase">PnL</div>
            <div className={`text-sm font-bold ${pnlColor}`}>
              {strategy.totalPnl >= 0 ? "+" : ""}${strategy.totalPnl.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-muted-foreground uppercase">Trades</div>
            <div className="text-sm font-bold text-foreground">{strategy.tradesCount}</div>
          </div>
        </div>

        {/* Toggle */}
        <Button
          variant={strategy.status === "active" ? "destructive" : "default"}
          size="sm"
          className="w-full text-xs h-7"
          onClick={() => onToggle(strategy.id)}
        >
          {strategy.status === "active" ? "⏸ Pause" : "▶ Activate"}
        </Button>
      </div>
    </motion.div>
  );
});

StrategyCard.displayName = "StrategyCard";

export default StrategyCard;
