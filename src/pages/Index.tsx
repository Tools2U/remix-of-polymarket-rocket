import { useTradingData } from "@/hooks/use-trading-data";
import TopBar from "@/components/dashboard/TopBar";
import StrategyCard from "@/components/dashboard/StrategyCard";
import BacktestTab from "@/components/dashboard/BacktestTab";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

const Index = () => {
  const { marketData, strategies, toggleStrategy, polymarkets, dataStatus } = useTradingData();

  return (
    <div className="min-h-screen flex flex-col bg-background relative">
      <div className="fixed inset-0 scanline z-50" />

      <TopBar marketData={marketData} totalPnl={0} />

      <main className="flex-1 p-4 space-y-4 relative z-10">
        <Tabs defaultValue="backtest" className="w-full">
          <TabsList className="bg-card border border-border">
            <TabsTrigger value="dashboard" className="font-mono text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              🚀 Live Dashboard
            </TabsTrigger>
            <TabsTrigger value="backtest" className="font-mono text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              🧪 Backtest Lab
            </TabsTrigger>
          </TabsList>

          <TabsContent value="dashboard" className="space-y-4">
            {/* Strategy cards — real status, no fake trades */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {strategies.map((s) => (
                <StrategyCard key={s.id} strategy={s} onToggle={toggleStrategy} />
              ))}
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

            {polymarkets.length === 0 && (
              <div className="rounded-lg border border-border bg-card p-8 text-center text-muted-foreground font-mono text-sm">
                <div className="text-3xl mb-3">🔌</div>
                <div>Waiting for live Polymarket data...</div>
                <div className="text-xs mt-1">Strategies will activate once API keys are configured</div>
              </div>
            )}

            <div className="text-center text-xs text-muted-foreground font-mono py-2 bg-muted rounded-lg p-3">
              ⚠️ Live trading requires API keys. Add your Polymarket CLOB credentials to enable real order placement.
            </div>
          </TabsContent>

          <TabsContent value="backtest">
            <BacktestTab />
          </TabsContent>
        </Tabs>

        <div className="text-center text-xs text-muted-foreground font-mono py-2">
          PolyRocket-5M © 2026 — Real data, real strategies, real backtests 🚀
        </div>
      </main>
    </div>
  );
};

export default Index;
