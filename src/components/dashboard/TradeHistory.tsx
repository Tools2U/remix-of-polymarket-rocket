import { type Trade, type StrategyName, getRandomDadJoke } from "@/lib/mock-data";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ScrollArea } from "@/components/ui/scroll-area";
import { motion, AnimatePresence } from "framer-motion";

interface TradeHistoryProps {
  trades: Trade[];
}

const strategyLabels: Record<StrategyName, string> = {
  arb_god: "⚡ Arb God",
  latency_sniper: "🎯 Sniper",
  momentum_moon: "🌙 Moon",
  maker_chad: "🏦 Chad",
};

const TradeHistory = ({ trades }: TradeHistoryProps) => {
  return (
    <ScrollArea className="h-full">
      <Table>
        <TableHeader>
          <TableRow className="border-border hover:bg-transparent">
            <TableHead className="text-[10px] uppercase text-muted-foreground font-mono">ID</TableHead>
            <TableHead className="text-[10px] uppercase text-muted-foreground font-mono">Time</TableHead>
            <TableHead className="text-[10px] uppercase text-muted-foreground font-mono">Strategy</TableHead>
            <TableHead className="text-[10px] uppercase text-muted-foreground font-mono">Side</TableHead>
            <TableHead className="text-[10px] uppercase text-muted-foreground font-mono">Price</TableHead>
            <TableHead className="text-[10px] uppercase text-muted-foreground font-mono">Size</TableHead>
            <TableHead className="text-[10px] uppercase text-muted-foreground font-mono text-right">PnL</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <AnimatePresence initial={false}>
            {trades.slice(0, 30).map((trade) => (
              <motion.tr
                key={trade.id}
                initial={{ opacity: 0, x: -20, backgroundColor: trade.pnl >= 0 ? "hsla(150,80%,50%,0.1)" : "hsla(0,72%,55%,0.1)" }}
                animate={{ opacity: 1, x: 0, backgroundColor: "transparent" }}
                transition={{ duration: 0.5 }}
                className="border-border text-xs font-mono group"
                title={trade.pnl > 0 ? `🚀 ${getRandomDadJoke()}` : ""}
              >
                <TableCell className="text-muted-foreground py-2">{trade.id}</TableCell>
                <TableCell className="text-muted-foreground py-2">
                  {new Date(trade.timestamp).toLocaleTimeString()}
                </TableCell>
                <TableCell className="py-2">{strategyLabels[trade.strategy]}</TableCell>
                <TableCell className="py-2">
                  <span className={trade.side === "YES" ? "text-[hsl(var(--profit))]" : "text-[hsl(var(--loss))]"}>
                    {trade.side}
                  </span>
                </TableCell>
                <TableCell className="py-2">${trade.price.toFixed(3)}</TableCell>
                <TableCell className="py-2">{trade.size}</TableCell>
                <TableCell className={`py-2 text-right font-bold ${trade.pnl >= 0 ? "text-[hsl(var(--profit))]" : "text-[hsl(var(--loss))]"}`}>
                  {trade.pnl >= 0 ? "+" : ""}${trade.pnl.toFixed(2)}
                  {trade.pnl > 20 && " 🚀"}
                </TableCell>
              </motion.tr>
            ))}
          </AnimatePresence>
        </TableBody>
      </Table>
    </ScrollArea>
  );
};

export default TradeHistory;
