import { useTradingData } from "@/hooks/use-trading-data";
import TopBar from "@/components/dashboard/TopBar";
import PnlChart from "@/components/dashboard/PnlChart";
import StrategyCard from "@/components/dashboard/StrategyCard";
import TradeHistory from "@/components/dashboard/TradeHistory";
import StatsBar from "@/components/dashboard/StatsBar";
import BacktestTab from "@/components/dashboard/BacktestTab";
import { getRandomDadJoke } from "@/lib/mock-data";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useState } from "react";

const Index = () => {
  const { trades, marketData, strategies, totalPnl, pnlHistory, toggleStrategy, polymarkets, dataStatus } = useTradingData();
  const [joke, setJoke] = useState("");

  // Show dad joke on profitable trades
  useEffect(() => {
    if (trades.length > 0 && trades[0].pnl > 10) {
      setJoke(getRandomDadJoke());
      const timer = setTimeout(() => setJoke(""), 4000);
      return () => clearTimeout(timer);
    }
  }, [trades]);

  return (
    <div className="min-h-screen flex flex-col bg-background relative">
      {/* Full-screen scanline overlay */}
      <div className="fixed inset-0 scanline z-50" />

      <TopBar marketData={marketData} totalPnl={totalPnl} />

      <main className="flex-1 p-4 space-y-4 relative z-10">
        {/* Dad joke toast */}
        <AnimatePresence>
          {joke && (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="fixed top-16 left-1/2 -translate-x-1/2 z-40 bg-card border border-[hsl(var(--profit))] rounded-lg px-4 py-2 text-sm text-foreground font-mono shadow-lg"
            >
              🚀 {joke} 🚀
            </motion.div>
          )}
        </AnimatePresence>

        <Tabs defaultValue="dashboard" className="w-full">
          <TabsList className="bg-card border border-border">
            <TabsTrigger value="dashboard" className="font-mono text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              🚀 Live Dashboard
            </TabsTrigger>
            <TabsTrigger value="backtest" className="font-mono text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              🧪 Backtest Lab
            </TabsTrigger>
          </TabsList>

          <TabsContent value="dashboard" className="space-y-4">
            {/* Stats Row */}
            <StatsBar trades={trades} totalPnl={totalPnl} />

            {/* Main Grid: Chart + Strategies */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 rounded-lg border border-border bg-card p-4 card-glow">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-semibold text-foreground font-[Space_Grotesk] flex items-center gap-2">
                    📈 Live PnL Curve
                  </h2>
                  <span className="text-[10px] text-muted-foreground font-mono">
                    {pnlHistory.length} data points
                  </span>
                </div>
                <div className="h-[280px]">
                  <PnlChart data={pnlHistory} />
                </div>
              </div>

              <div className="space-y-3">
                <h2 className="text-sm font-semibold text-foreground font-[Space_Grotesk] flex items-center gap-2">
                  🧠 Active Strategies
                </h2>
                {strategies.map((s) => (
                  <StrategyCard key={s.id} strategy={s} onToggle={toggleStrategy} />
                ))}
              </div>
            </div>

            {/* Real Polymarket Markets */}
            {polymarkets.length > 0 && (
              <div className="rounded-lg border border-border bg-card p-4 card-glow">
                <h2 className="text-sm font-semibold text-foreground font-[Space_Grotesk] flex items-center gap-2 mb-3">
                  🔴 Live Polymarket BTC Markets
                  <span className="text-[10px] text-muted-foreground font-mono">
                    ({polymarkets.length} active)
                  </span>
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {polymarkets.map((m) => (
                    <div key={m.id} className="rounded-lg border border-border bg-muted p-3 text-xs font-mono">
                      <div className="text-foreground font-semibold mb-1 truncate">{m.question}</div>
                      <div className="flex justify-between text-muted-foreground">
                        <span>Vol: ${Number(m.volume || 0).toFixed(0)}</span>
                        <span>Liq: ${Number(m.liquidity || 0).toFixed(0)}</span>
                      </div>
                      <div className="text-muted-foreground mt-1">
                        Ends: {new Date(m.endDate).toLocaleTimeString()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Trade History */}
            <div className="rounded-lg border border-border bg-card p-4 card-glow">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-foreground font-[Space_Grotesk] flex items-center gap-2">
                  📋 Trade History
                  <span className="text-[10px] text-muted-foreground font-mono">
                    (simulated trades — real market names)
                  </span>
                </h2>
                <span className="text-[10px] text-muted-foreground font-mono">
                  Last {Math.min(trades.length, 30)} trades
                </span>
              </div>
              <div className="h-[300px]">
                <TradeHistory trades={trades} />
              </div>
            </div>
          </TabsContent>

          <TabsContent value="backtest">
            <BacktestTab />
          </TabsContent>
        </Tabs>

        {/* Footer */}
        <div className="text-center text-xs text-muted-foreground font-mono py-2">
          PolyRocket-5M © 2026 — see you on the moon, frens 💎🙌 — Not financial advice, obviously 🚀
        </div>
      </main>
    </div>
  );
};

export default Index;
