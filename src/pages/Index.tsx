import { useMemo, useState, useCallback } from "react";
import { useTradingData } from "@/hooks/use-trading-data";
import { usePaperTrading } from "@/hooks/use-paper-trading";
import { type StrategyName } from "@/lib/mock-data";
import TopBar from "@/components/dashboard/TopBar";
import StrategyCard from "@/components/dashboard/StrategyCard";
import BacktestTab from "@/components/dashboard/BacktestTab";
import PaperTradingTab from "@/components/dashboard/PaperTradingTab";
import Leaderboard from "@/components/dashboard/Leaderboard";
import RiskAnalytics from "@/components/dashboard/RiskAnalytics";
import PnlChart from "@/components/dashboard/PnlChart";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { motion } from "framer-motion";
import { Component, type ReactNode } from "react";

// Error Boundary for production resilience
class ErrorBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { hasError: boolean; error?: Error }> {
  constructor(props: { children: ReactNode; fallback?: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background">
          <div className="rounded-lg border border-border bg-card p-8 text-center max-w-md">
            <div className="text-4xl mb-4">⚠️</div>
            <h2 className="text-lg font-semibold text-foreground font-[Space_Grotesk] mb-2">Something went wrong</h2>
            <p className="text-sm text-muted-foreground font-mono mb-4">{this.state.error?.message || "Unexpected error"}</p>
            <button
              onClick={() => { this.setState({ hasError: false }); window.location.reload(); }}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm font-mono"
            >
              Reload Dashboard
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const ALL_STRATEGIES: StrategyName[] = ["arb_god", "latency_sniper", "momentum_moon", "maker_chad", "rsi_reversal", "vwap_reclaim", "ema_crossover", "kronos_ai"];

const Index = () => {
  const { marketData, strategies, toggleStrategy, polymarkets, dataStatus, apiStatus } = useTradingData();
  
  const [activeStrategySet, setActiveStrategySet] = useState<Set<StrategyName>>(
    () => new Set(ALL_STRATEGIES)
  );

  const handleToggleStrategy = useCallback((id: string) => {
    const stratId = id as StrategyName;
    setActiveStrategySet(prev => {
      const next = new Set(prev);
      if (next.has(stratId)) next.delete(stratId);
      else next.add(stratId);
      return next;
    });
    toggleStrategy(id);
  }, [toggleStrategy]);

  const { portfolios, allTrades, totalPnl, totalEquity, aiState } = usePaperTrading(
    marketData.btcPrice, marketData.volume24h, activeStrategySet
  );

  // Merge paper trading stats into strategy cards
  const enrichedStrategies = strategies.map(s => ({
    ...s,
    totalPnl: portfolios[s.id]?.totalPnl ?? 0,
    winRate: portfolios[s.id]?.winRate ?? 0,
    tradesCount: portfolios[s.id]?.tradesCount ?? 0,
    status: activeStrategySet.has(s.id) ? "active" as const : "paused" as const,
  }));

  // Build PnL chart data
  const pnlChartData = useMemo(() =>
    allTrades
      .slice()
      .reverse()
      .reduce<{ time: string; pnl: number }[]>((acc, t) => {
        const cumPnl = (acc.length > 0 ? acc[acc.length - 1].pnl : 0) + t.pnl;
        acc.push({ time: new Date(t.timestamp).toLocaleTimeString(), pnl: +cumPnl.toFixed(2) });
        return acc;
      }, []),
    [allTrades]
  );

  // Aggregate profit factor for Live Dashboard
  const grossWins = allTrades.filter(t => t.pnl > 0).reduce((s, t) => s + t.pnl, 0);
  const grossLosses = Math.abs(allTrades.filter(t => t.pnl <= 0).reduce((s, t) => s + t.pnl, 0));
  const overallPF = grossLosses > 0 ? (grossWins / grossLosses).toFixed(2) : grossWins > 0 ? "∞" : "0.00";

  return (
    <ErrorBoundary>
    <div className="min-h-screen flex flex-col bg-background relative">
      <div className="fixed inset-0 scanline z-50 pointer-events-none" />

      <TopBar marketData={marketData} totalPnl={totalPnl} totalEquity={totalEquity} totalTrades={allTrades.length} dataStatus={dataStatus} aiState={aiState} />

      <main className="flex-1 p-3 md:p-4 space-y-4 relative z-10">
        {/* API Status Banner */}
        {apiStatus === "awaiting_keys" && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-lg border border-[hsl(var(--warning))] bg-muted p-3 text-xs font-mono flex items-center gap-3"
          >
            <span className="text-lg">🔑</span>
            <div>
              <span className="text-[hsl(var(--warning))] font-semibold">API Keys Required for Live Trading</span>
              <span className="text-muted-foreground ml-2">
                Paper trading & backtesting work without keys. {activeStrategySet.size} strategies active.
              </span>
            </div>
          </motion.div>
        )}
        {apiStatus === "connected" && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-lg border border-[hsl(var(--profit))] bg-muted p-3 text-xs font-mono flex items-center gap-3"
          >
            <span className="text-lg">✅</span>
            <span className="text-[hsl(var(--profit))] font-semibold">Connected to Polymarket CLOB — Live trading enabled</span>
          </motion.div>
        )}

        <Tabs defaultValue="paper" className="w-full">
          <TabsList className="bg-card border border-border">
            <TabsTrigger value="paper" className="font-mono text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              📝 Paper Trading
            </TabsTrigger>
            <TabsTrigger value="backtest" className="font-mono text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              🧪 Backtest Lab
            </TabsTrigger>
            <TabsTrigger value="risk" className="font-mono text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              📊 Risk Analytics
            </TabsTrigger>
            <TabsTrigger value="dashboard" className="font-mono text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              🚀 Live Dashboard
            </TabsTrigger>
          </TabsList>

          <TabsContent value="paper">
            <PaperTradingTab
              portfolios={portfolios}
              allTrades={allTrades}
              totalPnl={totalPnl}
              totalEquity={totalEquity}
              btcPrice={marketData.btcPrice}
              activeStrategies={activeStrategySet}
            />
          </TabsContent>

          <TabsContent value="backtest">
            <BacktestTab />
          </TabsContent>

          <TabsContent value="risk" className="space-y-4">
            <Leaderboard portfolios={portfolios} />
            <RiskAnalytics portfolios={portfolios} allTrades={allTrades} totalEquity={totalEquity} />
          </TabsContent>

          <TabsContent value="dashboard" className="space-y-4">
            {/* Strategy cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {enrichedStrategies.map((s) => (
                <StrategyCard key={s.id} strategy={s} onToggle={handleToggleStrategy} />
              ))}
            </div>

            {/* Cumulative PnL Chart */}
            {pnlChartData.length >= 2 && (
              <div className="rounded-lg border border-border bg-card p-4 card-glow">
                <h2 className="text-sm font-semibold text-foreground font-[Space_Grotesk] flex items-center gap-2 mb-3">
                  📈 Cumulative P&L — {activeStrategySet.size} Strategies Combined
                </h2>
                <div className="h-[300px]">
                  <PnlChart data={pnlChartData} />
                </div>
              </div>
            )}

            {/* Aggregate Stats */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: "Total Trades", value: allTrades.length.toLocaleString(), emoji: "📊" },
                { label: "Win Rate", value: `${allTrades.length > 0 ? ((allTrades.filter(t => t.pnl > 0).length / allTrades.length) * 100).toFixed(1) : "0.0"}%`, emoji: "🎯" },
                { label: "Total P&L", value: `${totalPnl >= 0 ? "+" : ""}$${totalPnl.toFixed(2)}`, emoji: "💰" },
                { label: "Total Equity", value: `$${totalEquity.toLocaleString()}`, emoji: "🏦" },
                { label: "Profit Factor", value: `${overallPF}x`, emoji: "📐" },
                { label: "Best Trade", value: allTrades.length > 0 ? `+$${Math.max(...allTrades.map(t => t.pnl)).toFixed(2)}` : "$0.00", emoji: "🏆" },
              ].map(stat => (
                <motion.div
                  key={stat.label}
                  className="rounded-lg border border-border bg-card p-4 card-glow"
                  whileHover={{ scale: 1.02 }}
                  transition={{ type: "spring", stiffness: 400 }}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-lg">{stat.emoji}</span>
                    <span className="text-[10px] uppercase text-muted-foreground">{stat.label}</span>
                  </div>
                  <div className="text-xl font-bold text-foreground font-mono">{stat.value}</div>
                </motion.div>
              ))}
            </div>

            {/* Real Polymarket Crypto Markets */}
            {polymarkets.length > 0 && (
              <div className="rounded-lg border border-border bg-card p-4 card-glow">
                <h2 className="text-sm font-semibold text-foreground font-[Space_Grotesk] flex items-center gap-2 mb-3">
                  🔴 Live Polymarket Crypto Markets
                  <span className="text-[10px] text-muted-foreground font-mono">
                    ({polymarkets.length} active · real-time from Polymarket API)
                  </span>
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {polymarkets.map((m) => {
                    let prices: number[] = [];
                    try { prices = JSON.parse(m.outcomePrices || "[]"); } catch {}
                    let outcomes: string[] = [];
                    try { outcomes = JSON.parse(m.outcomes || "[]"); } catch {}
                    return (
                      <div key={m.id} className="rounded-lg border border-border bg-muted p-3 text-xs font-mono">
                        <div className="text-foreground font-semibold mb-1 truncate">{m.question}</div>
                        <div className="flex justify-between text-muted-foreground mt-1">
                          <span>Vol: ${Number(m.volume || 0).toLocaleString()}</span>
                          <span>Liq: ${Number(m.liquidity || 0).toLocaleString()}</span>
                        </div>
                        {prices.length > 0 && outcomes.length > 0 && (
                          <div className="flex gap-2 mt-1.5">
                            {outcomes.map((o, i) => (
                              <span key={o} className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                prices[i] >= 0.5 ? "bg-[hsl(var(--profit)/0.15)] text-[hsl(var(--profit))]" : "bg-[hsl(var(--loss)/0.15)] text-[hsl(var(--loss))]"
                              }`}>
                                {o}: {(prices[i] * 100).toFixed(0)}%
                              </span>
                            ))}
                          </div>
                        )}
                        {m.endDate && (
                          <div className="text-muted-foreground mt-1">
                            Ends: {new Date(m.endDate).toLocaleDateString()}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {polymarkets.length === 0 && (
              <div className="rounded-lg border border-border bg-card p-8 text-center text-muted-foreground font-mono text-sm">
                <div className="text-3xl mb-3">📡</div>
                <div>Loading live crypto markets from Polymarket...</div>
                <div className="text-xs mt-1">Only real crypto/BTC markets are shown — no filler data</div>
              </div>
            )}
          </TabsContent>
        </Tabs>

        <div className="text-center text-xs text-muted-foreground font-mono py-2">
          PolyRocket-8M © 2026 — 8 strategies · $80K virtual capital · AI-enhanced · Real data · Your funds, your responsibility 🚀
        </div>
      </main>
    </div>
    </ErrorBoundary>
  );
};

export default Index;
