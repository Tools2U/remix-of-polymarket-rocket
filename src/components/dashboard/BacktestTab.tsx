import { forwardRef, useState, useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { motion, AnimatePresence } from "framer-motion";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";

interface TradeResult {
  entryTime: number;
  exitTime: number;
  side: "YES" | "NO";
  entryPrice: number;
  exitPrice: number;
  size: number;
  pnl: number;
  exitReason?: string;
}

interface StrategyResult {
  id: string;
  name: string;
  emoji: string;
  totalPnl: number;
  winRate: number;
  tradeCount: number;
  maxDrawdown: number;
  sharpeRatio: number;
  avgTrade: number;
  bestTrade: number;
  worstTrade: number;
  avgWin: number;
  avgLoss: number;
  profitFactor: number;
  equityCurve: { time: number; equity: number }[];
  trades: TradeResult[];
}

interface BacktestResponse {
  strategies: StrategyResult[];
  candleCount: number;
  periodDays: number;
  startDate: number;
  endDate: number;
}

const PERIOD_OPTIONS = [
  { label: "7D", days: 7 },
  { label: "30D", days: 30 },
  { label: "60D", days: 60 },
  { label: "83D", days: 83 },
];

const COLORS = ["hsl(var(--profit))", "hsl(var(--chart-2, 200 80% 60%))", "hsl(var(--warning))", "hsl(var(--chart-4, 280 70% 60%))"];

const BacktestTab = forwardRef<HTMLDivElement>((_, ref) => {
  const [results, setResults] = useState<BacktestResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedDays, setSelectedDays] = useState(30);
  const [selectedStrategy, setSelectedStrategy] = useState<string | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const hasAutoRun = useRef(false);

  // Load previous backtest runs
  useEffect(() => {
    supabase
      .from("backtest_runs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50)
      .then(({ data }) => {
        if (data) setHistory(data);
      });
  }, []);

  const runBacktest = async (days: number) => {
    setLoading(true);
    setError(null);
    setSelectedDays(days);
    try {
      const { data, error: fnError } = await supabase.functions.invoke("backtest", {
        body: { days },
      });
      if (fnError) throw fnError;
      setResults(data);

      // Save to DB (fire-and-forget, don't block UI)
      supabase.from("backtest_runs").insert({
        period_days: data.periodDays,
        candle_count: data.candleCount,
        start_date: new Date(data.startDate).toISOString(),
        end_date: new Date(data.endDate).toISOString(),
        strategies: data.strategies,
      }).then(({ error: insertErr }) => {
        if (insertErr) console.warn("Failed to save backtest:", insertErr.message);
        // Refresh history regardless
        supabase
          .from("backtest_runs")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(50)
          .then(({ data: hist }) => { if (hist) setHistory(hist); });
      });
    } catch (err: any) {
      setError(err.message || "Backtest failed");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!hasAutoRun.current) {
      hasAutoRun.current = true;
      runBacktest(30);
    }
  }, []);

  const mergedCurve = () => {
    if (!results) return [];
    const map = new Map<number, Record<string, number>>();
    for (const s of results.strategies) {
      for (const pt of s.equityCurve) {
        const existing = map.get(pt.time) || { time: pt.time };
        existing[s.id] = pt.equity;
        map.set(pt.time, existing);
      }
    }
    return Array.from(map.values()).sort((a, b) => (a.time as number) - (b.time as number));
  };

  const selected = results?.strategies.find(s => s.id === selectedStrategy);

  return (
    <div ref={ref} className="space-y-4">
      {/* Controls */}
      <div className="flex items-center gap-3 flex-wrap">
        <span className="text-sm text-muted-foreground font-mono">Period:</span>
        {PERIOD_OPTIONS.map(p => (
          <Button
            key={p.days}
            variant={selectedDays === p.days ? "default" : "outline"}
            size="sm"
            className="text-xs h-7 font-mono"
            onClick={() => runBacktest(p.days)}
            disabled={loading}
          >
            {p.label}
          </Button>
        ))}
        {loading && (
          <span className="text-xs text-muted-foreground font-mono animate-pulse ml-2">
            ⏳ Fetching {selectedDays}D of real hourly BTC candles...
          </span>
        )}
      </div>

      {error && (
        <div className="text-sm text-[hsl(var(--loss))] font-mono bg-muted rounded-lg p-3">
          ❌ {error}
        </div>
      )}

      {results && !loading && (
        <AnimatePresence mode="wait">
          <motion.div
            key={selectedDays}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-4"
          >
            {/* Summary bar */}
            <div className="text-xs text-muted-foreground font-mono bg-muted rounded-lg p-2 flex gap-4 flex-wrap">
              <span>📊 {results.candleCount.toLocaleString()} real candles</span>
              <span>📅 {new Date(results.startDate).toLocaleDateString()} → {new Date(results.endDate).toLocaleDateString()}</span>
              <span>🕐 1-hour intervals</span>
              <span>₿ BTC/USD</span>
            </div>

            {/* Strategy cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {results.strategies.map((s, i) => (
                <motion.div
                  key={s.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.1 }}
                  onClick={() => setSelectedStrategy(selectedStrategy === s.id ? null : s.id)}
                  className={`rounded-lg border p-4 cursor-pointer transition-all font-mono text-xs ${
                    selectedStrategy === s.id
                      ? "border-primary bg-card shadow-lg"
                      : "border-border bg-card/60 hover:bg-card"
                  }`}
                >
                  <div className="flex items-center gap-2 mb-3">
                    <span className="text-lg">{s.emoji}</span>
                    <span className="font-semibold text-foreground text-sm font-[Space_Grotesk]">{s.name}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-y-2 gap-x-4">
                    <div>
                      <div className="text-muted-foreground">PnL</div>
                      <div className={s.totalPnl >= 0 ? "text-[hsl(var(--profit))] font-bold" : "text-[hsl(var(--loss))] font-bold"}>
                        {s.totalPnl >= 0 ? "+" : ""}${s.totalPnl.toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">Win Rate</div>
                      <div className="text-foreground font-bold">{s.winRate}%</div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">Trades</div>
                      <div className="text-foreground">{s.tradeCount.toLocaleString()}</div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">Sharpe</div>
                      <div className={s.sharpeRatio > 1 ? "text-[hsl(var(--profit))]" : "text-[hsl(var(--warning))]"}>
                        {s.sharpeRatio}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">Profit Factor</div>
                      <div className={s.profitFactor >= 1 ? "text-[hsl(var(--profit))]" : "text-[hsl(var(--loss))]"}>
                        {s.profitFactor}x
                      </div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">Max DD</div>
                      <div className="text-[hsl(var(--loss))]">-${s.maxDrawdown.toFixed(2)}</div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">Avg Win</div>
                      <div className="text-[hsl(var(--profit))]">${s.avgWin?.toFixed(2) || "0.00"}</div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">Avg Loss</div>
                      <div className="text-[hsl(var(--loss))]">${s.avgLoss?.toFixed(2) || "0.00"}</div>
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>

            {/* Equity Curve Overlay */}
            <div className="rounded-lg border border-border bg-card p-4">
              <h3 className="text-sm font-semibold text-foreground font-[Space_Grotesk] mb-3 flex items-center gap-2">
                📈 Equity Curves {selectedStrategy ? `— ${selected?.emoji} ${selected?.name}` : "— All Strategies"}
              </h3>
              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={selectedStrategy && selected ? selected.equityCurve : mergedCurve()}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis
                      dataKey="time"
                      tickFormatter={(v) => new Date(v).toLocaleDateString()}
                      stroke="hsl(var(--muted-foreground))"
                      fontSize={10}
                    />
                    <YAxis
                      stroke="hsl(var(--muted-foreground))"
                      fontSize={10}
                      tickFormatter={(v) => `$${v}`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "hsl(var(--card))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: "8px",
                        fontSize: "11px",
                      }}
                      labelFormatter={(v) => new Date(v).toLocaleString()}
                      formatter={(v: number) => [`$${v.toFixed(2)}`, "Equity"]}
                    />
                    {selectedStrategy && selected ? (
                      <Line
                        type="monotone"
                        dataKey="equity"
                        stroke={COLORS[results.strategies.findIndex(s => s.id === selectedStrategy)] || COLORS[0]}
                        dot={false}
                        strokeWidth={2}
                      />
                    ) : (
                      results.strategies.map((s, i) => (
                        <Line
                          key={s.id}
                          type="monotone"
                          dataKey={s.id}
                          stroke={COLORS[i]}
                          dot={false}
                          strokeWidth={1.5}
                          name={`${s.emoji} ${s.name}`}
                        />
                      ))
                    )}
                    <Legend
                      wrapperStyle={{ fontSize: "11px", fontFamily: "monospace" }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Selected strategy trades */}
            {selected && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                className="rounded-lg border border-border bg-card p-4"
              >
                <h3 className="text-sm font-semibold text-foreground font-[Space_Grotesk] mb-3 flex items-center gap-2">
                  📋 {selected.emoji} {selected.name} — Last {selected.trades.length} Trades
                </h3>
                <div className="overflow-auto max-h-[250px]">
                  <table className="w-full text-xs font-mono">
                    <thead className="text-muted-foreground sticky top-0 bg-card">
                      <tr>
                        <th className="text-left py-1 px-2">Entry</th>
                        <th className="text-left py-1 px-2">Exit</th>
                        <th className="text-left py-1 px-2">Side</th>
                        <th className="text-right py-1 px-2">Entry $</th>
                        <th className="text-right py-1 px-2">Exit $</th>
                        <th className="text-right py-1 px-2">PnL</th>
                        <th className="text-left py-1 px-2">Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selected.trades.map((t, i) => (
                        <tr key={i} className="border-t border-border/50 hover:bg-muted/30">
                          <td className="py-1 px-2">{new Date(t.entryTime).toLocaleString()}</td>
                          <td className="py-1 px-2">{new Date(t.exitTime).toLocaleString()}</td>
                          <td className={`py-1 px-2 ${t.side === "YES" ? "text-[hsl(var(--profit))]" : "text-[hsl(var(--loss))]"}`}>
                            {t.side}
                          </td>
                          <td className="py-1 px-2 text-right">${t.entryPrice.toLocaleString()}</td>
                          <td className="py-1 px-2 text-right">${t.exitPrice.toLocaleString()}</td>
                          <td className={`py-1 px-2 text-right font-bold ${t.pnl >= 0 ? "text-[hsl(var(--profit))]" : "text-[hsl(var(--loss))]"}`}>
                            {t.pnl >= 0 ? "+" : ""}${t.pnl.toFixed(2)}
                          </td>
                          <td className="py-1 px-2 text-muted-foreground uppercase">
                            {t.exitReason || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-2 text-[10px] text-muted-foreground font-mono flex gap-4">
                  <span>Best: +${selected.bestTrade.toFixed(2)}</span>
                  <span>Worst: ${selected.worstTrade.toFixed(2)}</span>
                  <span>Avg Win: ${selected.avgWin?.toFixed(2) || "0.00"}</span>
                  <span>Avg Loss: ${selected.avgLoss?.toFixed(2) || "0.00"}</span>
                  <span>PF: {selected.profitFactor}x</span>
                </div>
              </motion.div>
            )}

            {/* History */}
            {history.length > 1 && (
              <div className="rounded-lg border border-border bg-card p-3">
                <h3 className="text-xs font-semibold text-muted-foreground font-mono mb-2">📜 Previous Backtest Runs</h3>
                <div className="flex gap-2 flex-wrap">
                  {history.map((h: any) => (
                    <div key={h.id} className="text-[10px] font-mono bg-muted rounded px-2 py-1 text-muted-foreground">
                      {h.period_days}D · {h.candle_count} candles · {new Date(h.created_at).toLocaleString()}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      )}

      {loading && !results && (
        <div className="text-center py-16 text-muted-foreground font-mono text-sm">
          <div className="text-4xl mb-4 animate-pulse">⏳</div>
          <div>Running {selectedDays}D backtest on real BTC candles...</div>
          <div className="text-xs mt-1">Fetching hourly candle data</div>
        </div>
      )}
    </div>
  );
});

BacktestTab.displayName = "BacktestTab";

export default BacktestTab;
