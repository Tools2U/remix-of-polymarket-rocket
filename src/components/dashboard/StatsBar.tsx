import { type Trade } from "@/lib/mock-data";
import { motion } from "framer-motion";

interface StatsBarProps {
  trades: Trade[];
  totalPnl: number;
}

const StatsBar = ({ trades, totalPnl }: StatsBarProps) => {
  const wins = trades.filter((t) => t.pnl > 0).length;
  const winRate = trades.length > 0 ? ((wins / trades.length) * 100).toFixed(1) : "0.0";
  const totalVolume = trades.reduce((sum, t) => sum + t.size * t.price, 0);
  const bestTrade = trades.length > 0 ? Math.max(...trades.map((t) => t.pnl)) : 0;

  const stats = [
    { label: "Total Trades", value: trades.length.toString(), emoji: "📊" },
    { label: "Win Rate", value: `${winRate}%`, emoji: "🎯" },
    { label: "Volume", value: `$${totalVolume.toFixed(0)}`, emoji: "💰" },
    { label: "Best Trade", value: `+$${bestTrade.toFixed(2)}`, emoji: "🏆" },
  ];

  return (
    <div className="grid grid-cols-4 gap-3">
      {stats.map((stat) => (
        <motion.div
          key={stat.label}
          className="rounded-lg border border-border bg-card p-3 card-glow"
          whileHover={{ scale: 1.02 }}
          transition={{ type: "spring", stiffness: 400 }}
        >
          <div className="flex items-center gap-2 mb-1">
            <span className="text-sm">{stat.emoji}</span>
            <span className="text-[10px] uppercase text-muted-foreground">{stat.label}</span>
          </div>
          <div className="text-lg font-bold text-foreground font-mono">{stat.value}</div>
        </motion.div>
      ))}
    </div>
  );
};

export default StatsBar;
