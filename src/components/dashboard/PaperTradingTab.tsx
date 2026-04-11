import { forwardRef, useMemo } from "react";
import { type PaperPortfolio, type PaperTrade } from "@/hooks/use-paper-trading";
import { type StrategyName } from "@/lib/mock-data";
import { motion } from "framer-motion";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";

interface PaperTradingTabProps {
  portfolios: Record<StrategyName, PaperPortfolio>;
  allTrades: PaperTrade[];
  totalPnl: number;
  totalEquity: number;
  btcPrice: number;
  activeStrategies?: Set<StrategyName>;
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

const COLORS: Record<StrategyName, string> = {
  arb_god: "hsl(var(--profit))",
  latency_sniper: "hsl(200, 80%, 60%)",
  momentum_moon: "hsl(var(--warning))",
  maker_chad: "hsl(280, 70%, 60%)",
  rsi_reversal: "hsl(340, 75%, 60%)",
  vwap_reclaim: "hsl(160, 70%, 50%)",
  ema_crossover: "hsl(45, 90%, 55%)",
  kronos_ai: "hsl(220, 90%, 65%)",
};

const EXIT_LABELS: Record<string, string> = {
  sl: "Stop Loss",
  tp: "Take Profit",
  timeout: "Timeout",
  signal: "Signal",
};

const STRATEGIES: StrategyName[] = ["arb_god", "latency_sniper", "momentum_moon", "maker_chad", "rsi_reversal", "vwap_reclaim", "ema_crossover", "kronos_ai"];

const PaperTradingTab = forwardRef<HTMLDivElement, PaperTradingTabProps>(({ portfolios, allTrades, totalPnl, totalEquity, btcPrice, activeStrategies }, ref) => {
  // Merge equity curves with forward-fill — memoized to avoid recalculating every render
  const curveData = useMemo(() => {
    const allTimes = new Set<number>();
    for (const id of STRATEGIES) {
      for (const pt of portfolios[id].equityCurve) {
        allTimes.add(pt.time);
      }
    }
    const sortedTimes = Array.from(allTimes).sort((a, b) => a - b);
    const lastKnown: Record<string, number> = {};
    
    return sortedTimes.map(time => {
      const point: Record<string, number> = { time };
      for (const id of STRATEGIES) {
        const curve = portfolios[id].equityCurve;
        // Binary-ish: find exact match (curves are sorted, use reverse scan for recent data)
        let found = false;
        for (let j = curve.length - 1; j >= 0; j--) {
          if (curve[j].time === time) {
            lastKnown[id] = curve[j].equity;
            point[id] = curve[j].equity;
            found = true;
            break;
          }
          if (curve[j].time < time) break;
        }
        if (!found && lastKnown[id] !== undefined) {
          point[id] = lastKnown[id];
        }
      }
      return point;
    });
  }, [portfolios]);

  const hasData = STRATEGIES.some(s => portfolios[s].equityCurve.length > 2);

  // Compute aggregate stats
  const totalTrades = STRATEGIES.reduce((s, id) => s + portfolios[id].tradesCount, 0);
  const totalWins = STRATEGIES.reduce((s, id) => s + portfolios[id].trades.filter(t => t.pnl > 0).length, 0);
  const overallWinRate = totalTrades > 0 ? ((totalWins / totalTrades) * 100).toFixed(1) : "0.0";
  const maxDD = Math.max(...STRATEGIES.map(id => portfolios[id].maxDrawdown), 0);
  const bestTrade = totalTrades > 0 ? Math.max(...STRATEGIES.map(id => portfolios[id].bestTrade)) : 0;
  const worstTrade = totalTrades > 0 ? Math.min(...STRATEGIES.map(id => portfolios[id].worstTrade)) : 0;
  const activeCount = activeStrategies ? activeStrategies.size : 8;

  // Aggregate profit factor
  const allPaperTrades = STRATEGIES.flatMap(id => portfolios[id].trades);
  const grossWins = allPaperTrades.filter(t => t.pnl > 0).reduce((s, t) => s + t.pnl, 0);
  const grossLosses = Math.abs(allPaperTrades.filter(t => t.pnl <= 0).reduce((s, t) => s + t.pnl, 0));
  const overallPF = grossLosses > 0 ? (grossWins / grossLosses).toFixed(2) : grossWins > 0 ? "∞" : "0.00";

  return (
    <div ref={ref} className="space-y-4">
      {/* Aggregate stats banner */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
        {[
          { label: "Total Equity", value: `$${totalEquity.toLocaleString()}`, color: "text-foreground" },
          { label: "Total P&L", value: `${totalPnl >= 0 ? "+" : ""}$${totalPnl.toFixed(2)}`, color: totalPnl >= 0 ? "text-[hsl(var(--profit))]" : "text-[hsl(var(--loss))]" },
          { label: "BTC Price", value: `$${btcPrice.toLocaleString()}`, color: "text-foreground" },
          { label: "Total Trades", value: totalTrades.toLocaleString(), color: "text-foreground" },
          { label: "Win Rate", value: `${overallWinRate}%`, color: "text-foreground" },
          { label: "Max Drawdown", value: maxDD > 0 ? `-$${maxDD.toFixed(2)}` : "$0.00", color: "text-[hsl(var(--loss))]" },
          { label: "Profit Factor", value: `${overallPF}x`, color: "text-foreground" },
          { label: "Active", value: `${activeCount}/8`, color: "text-foreground" },
        ].map(stat => (
          <motion.div
            key={stat.label}
            className="rounded-lg border border-border bg-card p-3 card-glow"
            whileHover={{ scale: 1.02 }}
          >
            <div className="text-[10px] uppercase text-muted-foreground mb-1">{stat.label}</div>
            <div className={`text-lg font-bold font-mono ${stat.color}`}>{stat.value}</div>
          </motion.div>
        ))}
      </div>

      {/* Portfolio cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8 gap-3">
        {STRATEGIES.map((id, i) => {
          const p = portfolios[id];
          const meta = STRATEGY_META[id];
          const isActive = !activeStrategies || activeStrategies.has(id);
          return (
            <motion.div
              key={id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.08 }}
              className={`rounded-lg border bg-card p-4 card-glow relative overflow-hidden ${
                isActive ? "border-border" : "border-border/50 opacity-60"
              }`}
            >
              <div className="relative z-10">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">{meta.emoji}</span>
                    <h3 className="text-xs font-semibold text-foreground font-[Space_Grotesk]">{meta.name}</h3>
                  </div>
                  <div className="flex items-center gap-1">
                    <div className={`w-2 h-2 rounded-full ${
                      !isActive ? "bg-[hsl(var(--loss))]" :
                      p.openPosition ? "bg-[hsl(var(--warning))]" : "bg-[hsl(var(--profit))]"
                    }`} style={isActive && !p.openPosition ? { animation: "pulse-green 2s infinite" } : undefined} />
                    <span className="text-[10px] text-muted-foreground uppercase">
                      {!isActive ? "PAUSED" : p.openPosition ? "IN TRADE" : "SCANNING"}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 mb-3 text-xs font-mono">
                  <div>
                    <div className="text-[10px] text-muted-foreground uppercase">Equity</div>
                    <div className="text-base font-bold text-foreground">${p.equity.toLocaleString()}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-muted-foreground uppercase">P&L</div>
                    <div className={`text-base font-bold ${p.totalPnl >= 0 ? "text-[hsl(var(--profit))]" : "text-[hsl(var(--loss))]"}`}>
                      {p.totalPnl >= 0 ? "+" : ""}${p.totalPnl.toFixed(2)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1 text-[10px] font-mono text-muted-foreground">
                  <div>WR: <span className="text-foreground font-semibold">{p.winRate}%</span></div>
                  <div>Trades: <span className="text-foreground font-semibold">{p.tradesCount}</span></div>
                  <div>DD: <span className="text-[hsl(var(--loss))]">-${p.maxDrawdown.toFixed(0)}</span></div>
                  <div>PF: <span className="text-foreground font-semibold">{p.profitFactor}x</span></div>
                </div>

                {p.openPosition && (
                  <div className="mt-2 p-2 rounded bg-muted text-[10px] font-mono border border-border/50">
                    <span className={p.openPosition.side === "YES" ? "text-[hsl(var(--profit))] font-bold" : "text-[hsl(var(--loss))] font-bold"}>
                      {p.openPosition.side}
                    </span>
                    <span className="text-muted-foreground"> @ ${p.openPosition.entryPrice.toLocaleString()}</span>
                    <span className="text-muted-foreground"> · ${p.openPosition.size}</span>
                    <div className="flex gap-2 mt-1">
                      <span className="text-[hsl(var(--loss))]">SL: ${p.openPosition.stopLoss.toFixed(0)}</span>
                      <span className="text-[hsl(var(--profit))]">TP: ${p.openPosition.takeProfit.toFixed(0)}</span>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Equity curve */}
      {hasData && (
        <div className="rounded-lg border border-border bg-card p-4">
          <h3 className="text-sm font-semibold text-foreground font-[Space_Grotesk] mb-3">
            📈 Live Paper Equity Curves — {activeCount} Strategies
          </h3>
          <div className="h-[340px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={curveData}>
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
                  tickFormatter={(v) => `$${v}`}
                  domain={['auto', 'auto']}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "hsl(var(--card))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: "8px",
                    fontSize: "11px",
                  }}
                  labelFormatter={(v) => new Date(v).toLocaleTimeString()}
                  formatter={(v: number, name: string) => [`$${v.toFixed(2)}`, STRATEGY_META[name as StrategyName]?.name || name]}
                />
                {STRATEGIES.map(id => (
                  <Line
                    key={id}
                    type="monotone"
                    dataKey={id}
                    stroke={COLORS[id]}
                    dot={false}
                    strokeWidth={2}
                    name={id}
                    connectNulls
                  />
                ))}
                <Legend
                  wrapperStyle={{ fontSize: "11px", fontFamily: "monospace" }}
                  formatter={(value: string) => {
                    const meta = STRATEGY_META[value as StrategyName];
                    return meta ? `${meta.emoji} ${meta.name}` : value;
                  }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {!hasData && (
        <div className="rounded-lg border border-border bg-card p-8 text-center text-muted-foreground font-mono text-sm">
          <div className="text-3xl mb-3 animate-pulse">📊</div>
          <div>Collecting live BTC price data for strategy signals...</div>
          <div className="text-xs mt-1">Paper trades appear as strategies detect entry signals (~15-30 seconds)</div>
        </div>
      )}

      {/* Recent trades */}
      {allTrades.length > 0 && (
        <div className="rounded-lg border border-border bg-card p-4">
          <h3 className="text-sm font-semibold text-foreground font-[Space_Grotesk] mb-3 flex items-center gap-2">
            📋 Paper Trade Log
            <span className="text-xs text-muted-foreground font-mono">({allTrades.length} total)</span>
          </h3>
          <div className="overflow-auto max-h-[400px]">
            <table className="w-full text-xs font-mono">
              <thead className="text-muted-foreground sticky top-0 bg-card z-10">
                <tr>
                  <th className="text-left py-1.5 px-2">Time</th>
                  <th className="text-left py-1.5 px-2">Strategy</th>
                  <th className="text-left py-1.5 px-2">Side</th>
                  <th className="text-right py-1.5 px-2">Entry</th>
                  <th className="text-right py-1.5 px-2">Exit</th>
                  <th className="text-right py-1.5 px-2">Size</th>
                  <th className="text-right py-1.5 px-2">PnL</th>
                  <th className="text-right py-1.5 px-2">Hold</th>
                  <th className="text-left py-1.5 px-2">Exit Reason</th>
                </tr>
              </thead>
              <tbody>
                {allTrades.slice(0, 500).map((t) => (
                  <tr key={t.id} className="border-t border-border/50 hover:bg-muted/30">
                    <td className="py-1.5 px-2">{new Date(t.timestamp).toLocaleTimeString()}</td>
                    <td className="py-1.5 px-2">{STRATEGY_META[t.strategy]?.emoji} {STRATEGY_META[t.strategy]?.name}</td>
                    <td className={`py-1.5 px-2 font-bold ${t.side === "YES" ? "text-[hsl(var(--profit))]" : "text-[hsl(var(--loss))]"}`}>
                      {t.side}
                    </td>
                    <td className="py-1.5 px-2 text-right">${t.entryPrice.toLocaleString()}</td>
                    <td className="py-1.5 px-2 text-right">${t.exitPrice.toLocaleString()}</td>
                    <td className="py-1.5 px-2 text-right">${t.size}</td>
                    <td className={`py-1.5 px-2 text-right font-bold ${t.pnl >= 0 ? "text-[hsl(var(--profit))]" : "text-[hsl(var(--loss))]"}`}>
                      {t.pnl >= 0 ? "+" : ""}${t.pnl.toFixed(2)}
                    </td>
                    <td className="py-1.5 px-2 text-right text-muted-foreground">
                      {t.holdDuration ? `${t.holdDuration}s` : "—"}
                    </td>
                    <td className="py-1.5 px-2 text-muted-foreground uppercase">
                      {EXIT_LABELS[t.exitReason || ""] || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="text-center text-[10px] text-muted-foreground font-mono py-1">
        ⚠️ Paper trading only — no real orders placed · 8 strategies × $10,000 virtual each · AI-enhanced · Data persisted to database
      </div>
    </div>
  );
});

PaperTradingTab.displayName = "PaperTradingTab";

export default PaperTradingTab;
