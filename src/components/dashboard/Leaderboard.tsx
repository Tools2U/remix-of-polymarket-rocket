import { forwardRef, useMemo } from "react";
import { type PaperPortfolio } from "@/hooks/use-paper-trading";
import { type StrategyName } from "@/lib/mock-data";
import { motion } from "framer-motion";

interface LeaderboardProps {
  portfolios: Record<StrategyName, PaperPortfolio>;
}

const STRATEGY_META: Record<StrategyName, { name: string; emoji: string }> = {
  arb_god: { name: "Sum<1 Arb God", emoji: "⚡" },
  latency_sniper: { name: "Chainlink Latency Sniper", emoji: "🎯" },
  momentum_moon: { name: "Binance Momentum Moon", emoji: "🌙" },
  maker_chad: { name: "Maker Rebate Chad", emoji: "🏦" },
  rsi_reversal: { name: "RSI Mean Reverter", emoji: "🔄" },
  vwap_reclaim: { name: "VWAP Reclaim Alpha", emoji: "📊" },
  ema_crossover: { name: "EMA Trend Surfer", emoji: "🏄" },
  kronos_ai: { name: "Kronos AI Oracle", emoji: "🧠" },
};

const STRATEGIES: StrategyName[] = ["arb_god", "latency_sniper", "momentum_moon", "maker_chad", "rsi_reversal", "vwap_reclaim", "ema_crossover", "kronos_ai"];

type SortKey = "pnl" | "winRate" | "profitFactor" | "trades" | "drawdown";

function calcSharpe(trades: { pnl: number }[]): number {
  if (trades.length < 2) return 0;
  const pnls = trades.map(t => t.pnl);
  const avg = pnls.reduce((s, p) => s + p, 0) / pnls.length;
  const std = Math.sqrt(pnls.reduce((s, p) => s + (p - avg) ** 2, 0) / pnls.length);
  if (std === 0) return 0;
  return +((avg / std) * Math.sqrt(252 * 24)).toFixed(2);
}

const Leaderboard = forwardRef<HTMLDivElement, LeaderboardProps>(({ portfolios }, ref) => {
  const ranked = useMemo(() => {
    return STRATEGIES.map(id => {
      const p = portfolios[id];
      const meta = STRATEGY_META[id];
      const sharpe = calcSharpe(p.trades);
      // Composite score: weighted blend of key metrics
      const normalizedPnl = p.totalPnl / 100;
      const normalizedWR = p.winRate / 100;
      const normalizedPF = Math.min(p.profitFactor, 5) / 5;
      const normalizedSharpe = Math.min(Math.max(sharpe, -3), 3) / 3;
      const score = +(normalizedPnl * 0.35 + normalizedWR * 0.2 + normalizedPF * 0.25 + normalizedSharpe * 0.2).toFixed(3);

      return { id, ...meta, ...p, sharpe, score };
    }).sort((a, b) => b.score - a.score);
  }, [portfolios]);

  const medals = ["🥇", "🥈", "🥉", "4️⃣", "5️⃣", "6️⃣", "7️⃣"];

  return (
    <div ref={ref} className="rounded-lg border border-border bg-card p-4 card-glow">
      <h3 className="text-sm font-semibold text-foreground font-[Space_Grotesk] flex items-center gap-2 mb-4">
        🏆 Strategy Leaderboard
        <span className="text-[10px] text-muted-foreground font-mono">
          (ranked by composite score: PnL 35% · PF 25% · WR 20% · Sharpe 20%)
        </span>
      </h3>

      <div className="overflow-auto">
        <table className="w-full text-xs font-mono">
          <thead className="text-muted-foreground">
            <tr className="border-b border-border">
              <th className="text-left py-2 px-2">Rank</th>
              <th className="text-left py-2 px-2">Strategy</th>
              <th className="text-right py-2 px-2">Score</th>
              <th className="text-right py-2 px-2">PnL</th>
              <th className="text-right py-2 px-2">Win Rate</th>
              <th className="text-right py-2 px-2">Profit Factor</th>
              <th className="text-right py-2 px-2">Sharpe</th>
              <th className="text-right py-2 px-2">Trades</th>
              <th className="text-right py-2 px-2">Max DD</th>
              <th className="text-right py-2 px-2">Equity</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((s, i) => (
              <motion.tr
                key={s.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.08 }}
                className={`border-b border-border/30 hover:bg-muted/30 transition-colors ${
                  i === 0 ? "bg-[hsl(var(--profit)/0.05)]" : ""
                }`}
              >
                <td className="py-2.5 px-2 text-lg">{medals[i]}</td>
                <td className="py-2.5 px-2">
                  <div className="flex items-center gap-2">
                    <span className="text-base">{s.emoji}</span>
                    <span className="text-foreground font-semibold font-[Space_Grotesk]">{s.name}</span>
                  </div>
                </td>
                <td className="py-2.5 px-2 text-right">
                  <span className={`font-bold text-sm ${
                    s.score > 0.1 ? "text-[hsl(var(--profit))]" :
                    s.score > 0 ? "text-[hsl(var(--warning))]" :
                    "text-[hsl(var(--loss))]"
                  }`}>
                    {s.score.toFixed(3)}
                  </span>
                </td>
                <td className={`py-2.5 px-2 text-right font-bold ${s.totalPnl >= 0 ? "text-[hsl(var(--profit))]" : "text-[hsl(var(--loss))]"}`}>
                  {s.totalPnl >= 0 ? "+" : ""}${s.totalPnl.toFixed(2)}
                </td>
                <td className="py-2.5 px-2 text-right text-foreground">{s.winRate}%</td>
                <td className={`py-2.5 px-2 text-right ${s.profitFactor >= 1 ? "text-[hsl(var(--profit))]" : "text-[hsl(var(--loss))]"}`}>
                  {s.profitFactor}x
                </td>
                <td className={`py-2.5 px-2 text-right ${
                  s.sharpe > 1 ? "text-[hsl(var(--profit))]" :
                  s.sharpe > 0 ? "text-[hsl(var(--warning))]" :
                  "text-[hsl(var(--loss))]"
                }`}>
                  {s.sharpe}
                </td>
                <td className="py-2.5 px-2 text-right text-foreground">{s.tradesCount}</td>
                <td className="py-2.5 px-2 text-right text-[hsl(var(--loss))]">
                  {s.maxDrawdown > 0 ? `-$${s.maxDrawdown.toFixed(2)}` : "$0.00"}
                </td>
                <td className="py-2.5 px-2 text-right text-foreground font-semibold">
                  ${s.equity.toLocaleString()}
                </td>
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Strategy performance bars */}
      <div className="mt-4 space-y-2">
        {ranked.map((s, i) => {
          const maxEquity = Math.max(...ranked.map(r => r.equity), 10001);
          const barWidth = Math.max(5, (s.equity / maxEquity) * 100);
          return (
            <div key={s.id} className="flex items-center gap-3 text-xs font-mono">
              <span className="w-5 text-center">{medals[i]}</span>
              <span className="w-8 text-muted-foreground">{s.emoji}</span>
              <div className="flex-1 h-5 bg-muted rounded-full overflow-hidden relative">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${barWidth}%` }}
                  transition={{ duration: 0.8, delay: i * 0.1 }}
                  className={`h-full rounded-full ${
                    s.totalPnl >= 0
                      ? "bg-gradient-to-r from-[hsl(var(--profit)/0.6)] to-[hsl(var(--profit))]"
                      : "bg-gradient-to-r from-[hsl(var(--loss)/0.6)] to-[hsl(var(--loss))]"
                  }`}
                />
                <span className="absolute inset-0 flex items-center px-2 text-[10px] font-bold text-foreground">
                  ${s.equity.toLocaleString()}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});

Leaderboard.displayName = "Leaderboard";
export default Leaderboard;
