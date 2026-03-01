
-- Drop existing restrictive policies and create permissive ones
DROP POLICY IF EXISTS "Allow all access to backtest_runs" ON public.backtest_runs;
DROP POLICY IF EXISTS "Allow all access to paper_trades" ON public.paper_trades;

-- Create permissive policies (default is PERMISSIVE)
CREATE POLICY "Allow all access to backtest_runs" ON public.backtest_runs
  FOR ALL
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow all access to paper_trades" ON public.paper_trades
  FOR ALL
  USING (true)
  WITH CHECK (true);
