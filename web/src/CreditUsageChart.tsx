import { useEffect, useState } from 'react';
import { api } from './account';
import { AreaChart } from './components/charts/area-chart';
import { Area } from './components/charts/area';
import { Grid } from './components/charts/grid';
import { XAxis } from './components/charts/x-axis';
import { ChartTooltip } from './components/charts/tooltip';

type UsageDay = { date: string; used: number; purchased: number; adjusted: number };
type Usage = { days: number; activity: UsageDay[] };

export default function CreditUsageChart() {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    api<Usage>('/api/v1/me/usage?days=30').then(value => {
      if (live) setUsage(value);
    }).catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, []);
  const totalUsed = usage?.activity.reduce((sum, day) => sum + day.used, 0) ?? 0;
  return <section className="credit-usage" aria-labelledby="credit-usage-title">
    <div className="credit-usage-head"><div><h3 id="credit-usage-title">Credit activity</h3><p>Daily usage and purchases · last 30 days</p></div>{usage && <strong>{totalUsed.toLocaleString()}<small> used</small></strong>}</div>
    {usage ? <>
      <AreaChart data={usage.activity} xDataKey="date" className="credit-usage-chart" animationDuration={650}>
        <Grid horizontal numTicksRows={3} />
        <Area dataKey="used" stroke="var(--color-primary, #7868f6)" fill="var(--color-primary, #7868f6)" fillOpacity={0.18} />
        <Area dataKey="purchased" stroke="var(--color-chart-2, #53ad9f)" fill="var(--color-chart-2, #53ad9f)" fillOpacity={0.07} />
        <XAxis numTicks={5} />
        <ChartTooltip />
      </AreaChart>
      <div className="credit-usage-legend"><span><i/>Credits used</span><span><i/>Credits purchased</span></div>
    </> : <p className="credit-usage-state" role={error ? 'status' : 'status'}>{error ? 'Usage history is temporarily unavailable.' : 'Loading your recent activity…'}</p>}
  </section>;
}
