import { forwardRef, useMemo } from "react";
import { type PaperPortfolio, type PaperTrade } from "@/hooks/use-paper-trading";
import { type StrategyName } from "@/lib/mock-data";
import { motion } from "framer-motion";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, Cell,
} from "recharts";

interface RiskAnalyticsProps {
  portfolios: Record<StrategyName, PaperPortfolio>;
  allTrades: PaperTrade[];
  totalEquity: number;
}

const STRATEGY_META: Record<StrategyName, { name: string; emoji: string; color: string }> = {
  arb_god: { name: "Arb God", emoji: "⚡", color: "hsl(150, 80%, 50%)" },
  latency_sniper: { name: "Latency Sniper", emoji: "🎯", color: "hsl(200, 80%, 60%)" },
  momentum_moon: { name: "Momentum Moon", emoji: "🌙", color: "hsl(35, 100%, 55%)" },
  maker_chad: { name: "Maker Chad", emoji: "🏦", color: "hsl(280, 70%, 60%)" },
  rsi_reversal: { name: "RSI Reverter", emoji: "🔄", color: "hsl(340, 75%, 60%)" },
  vwap_reclaim: { name: "VWAP Reclaim", emoji: "📊", color: "hsl(160, 70%, 50%)" },
  ema_crossover: { name: "EMA Surfer", emoji: "🏄", color: "hsl(45, 90%, 55%)" },
  kronos_ai: { name: "Kronos AI", emoji: "🧠", color: "hsl(220, 90%, 65%)" },
};

const STRATEGIES: StrategyName[] = ["arb_god", "latency_sniper", "momentum_moon", "maker_chad", "rsi_reversal", "vwap_reclaim", "ema_crossover", "kronos_ai"];
const INITIAL_BALANCE = 10000;

const RiskAnalytics = forwardRef<HTMLDivElement, RiskAnalyticsProps>(({ portfolios, allTrades, totalEquity }, ref) => {

  // Drawdown curve for combined portfolio
  const drawdownData = useMemo(() => {
    if (allTrades.length === 0) return [];
    const sorted = [...allTrades].sort((a, b) => a.timestamp - b.timestamp);
    let equity = 70000; // 7 strategies × $10K
    let peak = equity;
    const points: { time: number; equity: number; drawdown: number; drawdownPct: number }[] = [];

    for (const t of sorted) {
      equity += t.pnl;
      if (equity > peak) peak = equity;
      const dd = peak - equity;
      const ddPct = peak > 0 ? (dd / peak) * 100 : 0;
      points.push({ time: t.timestamp, equity: +equity.toFixed(2), drawdown: +dd.toFixed(2), drawdownPct: +ddPct.toFixed(2) });
    }

    // Sample to max 200 points
    if (points.length > 200) {
      const step = Math.ceil(points.length / 200);
      return points.filter((_, i) => i % step === 0);
    }
    return points;
  }, [allTrades]);

  // Exit reason distribution
  const exitReasonData = useMemo(() => {
    const counts: Record<string, number> = { sl: 0, tp: 0, timeout: 0, signal: 0, other: 0 };
    for (const t of allTrades) {
      const r = t.exitReason || "other";
      counts[r] = (counts[r] || 0) + 1;
    }
    return [
      { name: "Stop Loss", value: counts.sl, color: "hsl(0, 72%, 55%)" },
      { name: "Take Profit", value: counts.tp, color: "hsl(150, 80%, 50%)" },
      { name: "Timeout", value: counts.timeout, color: "hsl(35, 100%, 55%)" },
      { name: "Signal", value: counts.signal, color: "hsl(200, 80%, 60%)" },
      { name: "Other", value: counts.other, color: "hsl(220, 10%, 50%)" },
    ].filter(d => d.value > 0);
  }, [allTrades]);

  // PnL distribution histogram
  const pnlDistribution = useMemo(() => {
    if (allTrades.length === 0) return [];
    const pnls = allTrades.map(t => t.pnl);
    const min = Math.min(...pnls);
    const max = Math.max(...pnls);
    const range = max - min;
    if (range === 0) return [{ bucket: "$0", count: pnls.length, isPositive: true }];
    
    const bucketCount = Math.min(20, Math.max(5, Math.ceil(pnls.length / 10)));
    const bucketSize = range / bucketCount;
    const buckets: { bucket: string; count: number; isPositive: boolean; midpoint: number }[] = [];

    for (let i = 0; i < bucketCount; i++) {
      const lo = min + i * bucketSize;
      const hi = lo + bucketSize;
      const midpoint = (lo + hi) / 2;
      const count = pnls.filter(p => p >= lo && (i === bucketCount - 1 ? p <= hi : p < hi)).length;
      buckets.push({
        bucket: `$${midpoint.toFixed(1)}`,
        count,
        isPositive: midpoint >= 0,
        midpoint,
      });
    }
    return buckets;
  }, [allTrades]);

  // Per-strategy risk metrics
  const strategyRisk = useMemo(() => {
    return STRATEGIES.map(id => {
      const p = portfolios[id];
      const meta = STRATEGY_META[id];
      const trades = p.trades;
      const returnPct = ((p.equity - INITIAL_BALANCE) / INITIAL_BALANCE) * 100;
      
      // Consecutive losses
      let maxConsecLosses = 0, currentStreak = 0;
      for (const t of [...trades].reverse()) {
        if (t.pnl < 0) { currentStreak++; maxConsecLosses = Math.max(maxConsecLosses, currentStreak); }
        else currentStreak = 0;
      }

      // Average hold duration
      const avgHold = trades.length > 0
        ? Math.round(trades.reduce((s, t) => s + (t.holdDuration || 0), 0) / trades.length)
        : 0;

      return {
        id, ...meta,
        returnPct: +returnPct.toFixed(2),
        maxDD: p.maxDrawdown,
        maxConsecLosses,
        avgHold,
        tradesCount: p.tradesCount,
        profitFactor: p.profitFactor,
      };
    });
  }, [portfolios]);

  if (allTrades.length === 0) {
    return (
      <div ref={ref} className="rounded-lg border border-border bg-card p-8 text-center text-muted-foreground font-mono text-sm">
        <div className="text-3xl mb-3">📊</div>
        <div>Collecting trade data for risk analysis...</div>
        <div className="text-xs mt-1">Analytics appear after strategies complete their first trades</div>
      </div>
    );
  }

  return (
    <div ref={ref} className="space-y-4">
      {/* Risk Metrics Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
        {strategyRisk.map((s, i) => (
          <motion.div
            key={s.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.06 }}
            className="rounded-lg border border-border bg-card p-3 card-glow"
          >
            <div className="flex items-center gap-1.5 mb-2">
              <span>{s.emoji}</span>
              <span className="text-[10px] font-semibold text-foreground font-[Space_Grotesk]">{s.name}</span>
            </div>
            <div className="grid grid-cols-2 gap-1 text-[10px] font-mono">
              <div>
                <div className="text-muted-foreground">Return</div>
                <div className={s.returnPct >= 0 ? "text-[hsl(var(--profit))] font-bold" : "text-[hsl(var(--loss))] font-bold"}>
                  {s.returnPct >= 0 ? "+" : ""}{s.returnPct}%
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Max DD</div>
                <div className="text-[hsl(var(--loss))]">-${s.maxDD.toFixed(0)}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Max Losses</div>
                <div className="text-foreground">{s.maxConsecLosses}x</div>
              </div>
              <div>
                <div className="text-muted-foreground">Avg Hold</div>
                <div className="text-foreground">{s.avgHold}s</div>
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      {/* Drawdown Chart */}
      {drawdownData.length > 2 && (
        <div className="rounded-lg border border-border bg-card p-4">
          <h3 className="text-sm font-semibold text-foreground font-[Space_Grotesk] mb-3 flex items-center gap-2">
            📉 Portfolio Drawdown Curve
          </h3>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={drawdownData}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis
                  dataKey="time"
                  tickFormatter={(v) => new Date(v).toLocaleTimeString()}
                  stroke="hsl(var(--muted-foreground))"
                  fontSize={10}
                />
                <YAxis
                  stroke="hsl(var(--muted-foreground))"
                  fontSize={10}
                  tickFormatter={(v) => `-$${v}`}
                  reversed
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "hsl(var(--card))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: "8px",
                    fontSize: "11px",
                  }}
                  labelFormatter={(v) => new Date(v).toLocaleTimeString()}
                  formatter={(v: number) => [`-$${v.toFixed(2)}`, "Drawdown"]}
                />
                <defs>
                  <linearGradient id="ddGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="hsl(0, 72%, 55%)" stopOpacity={0.6} />
                    <stop offset="100%" stopColor="hsl(0, 72%, 55%)" stopOpacity={0.05} />
                  </linearGradient>
                </defs>
                <Area
                  type="monotone"
                  dataKey="drawdown"
                  stroke="hsl(0, 72%, 55%)"
                  strokeWidth={2}
                  fill="url(#ddGrad)"
                  dot={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* PnL Distribution */}
        {pnlDistribution.length > 1 && (
          <div className="rounded-lg border border-border bg-card p-4">
            <h3 className="text-sm font-semibold text-foreground font-[Space_Grotesk] mb-3 flex items-center gap-2">
              📊 PnL Distribution
            </h3>
            <div className="h-[200px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pnlDistribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="bucket" stroke="hsl(var(--muted-foreground))" fontSize={9} />
                  <YAxis stroke="hsl(var(--muted-foreground))" fontSize={10} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "8px",
                      fontSize: "11px",
                    }}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                    {pnlDistribution.map((entry, i) => (
                      <Cell key={i} fill={entry.isPositive ? "hsl(150, 80%, 50%)" : "hsl(0, 72%, 55%)"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Exit Reason Breakdown */}
        <div className="rounded-lg border border-border bg-card p-4">
          <h3 className="text-sm font-semibold text-foreground font-[Space_Grotesk] mb-3 flex items-center gap-2">
            🎯 Exit Reason Breakdown
          </h3>
          <div className="space-y-3">
            {exitReasonData.map((d, i) => {
              const total = exitReasonData.reduce((s, r) => s + r.value, 0);
              const pct = total > 0 ? (d.value / total) * 100 : 0;
              return (
                <motion.div
                  key={d.name}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.08 }}
                  className="flex items-center gap-3 text-xs font-mono"
                >
                  <span className="w-24 text-muted-foreground">{d.name}</span>
                  <div className="flex-1 h-4 bg-muted rounded-full overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.6, delay: i * 0.1 }}
                      className="h-full rounded-full"
                      style={{ backgroundColor: d.color }}
                    />
                  </div>
                  <span className="w-12 text-right text-foreground font-semibold">{d.value}</span>
                  <span className="w-12 text-right text-muted-foreground">{pct.toFixed(0)}%</span>
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
});

RiskAnalytics.displayName = "RiskAnalytics";
export default RiskAnalytics;
