
-- Drop ALL existing policies (they are restrictive, blocking everything)
DROP POLICY IF EXISTS "Allow all access to paper_trades" ON public.paper_trades;
DROP POLICY IF EXISTS "Allow all access to backtest_runs" ON public.backtest_runs;

-- Create truly PERMISSIVE policies for public trading data
CREATE POLICY "public_paper_trades_all"
  ON public.paper_trades FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "public_backtest_runs_all"
  ON public.backtest_runs FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Add exit_reason column to paper_trades for analytics
ALTER TABLE public.paper_trades ADD COLUMN IF NOT EXISTS exit_reason text;
