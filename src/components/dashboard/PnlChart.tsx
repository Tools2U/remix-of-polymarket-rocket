import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Area, AreaChart, XAxis, YAxis, ReferenceLine } from "recharts";

interface PnlChartProps {
  data: { time: string; pnl: number }[];
}

const chartConfig: ChartConfig = {
  pnl: { label: "PnL ($)", color: "hsl(150, 80%, 50%)" },
};

const PnlChart = ({ data }: PnlChartProps) => {
  if (data.length < 2) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground text-sm font-mono">
        ⏳ Accumulating data points...
      </div>
    );
  }

  return (
    <ChartContainer config={chartConfig} className="h-full w-full">
      <AreaChart data={data} margin={{ top: 5, right: 10, left: 10, bottom: 0 }}>
        <defs>
          <linearGradient id="pnlGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(150, 80%, 50%)" stopOpacity={0.4} />
            <stop offset="100%" stopColor="hsl(150, 80%, 50%)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <XAxis
          dataKey="time"
          tick={{ fill: "hsl(220, 10%, 50%)", fontSize: 10 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tick={{ fill: "hsl(220, 10%, 50%)", fontSize: 10 }}
          axisLine={false}
          tickLine={false}
          tickFormatter={(v) => `$${v}`}
        />
        <ReferenceLine y={0} stroke="hsl(220, 10%, 25%)" strokeDasharray="3 3" />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Area
          type="monotone"
          dataKey="pnl"
          stroke="hsl(150, 80%, 50%)"
          strokeWidth={2}
          fill="url(#pnlGradient)"
          dot={false}
          animationDuration={300}
        />
      </AreaChart>
    </ChartContainer>
  );
};

export default PnlChart;
