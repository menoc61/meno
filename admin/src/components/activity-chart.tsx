'use client';
import { BarChart } from '@/components/charts/bar-chart';
import { Bar } from '@/components/charts/bar';
import { BarXAxis } from '@/components/charts/bar-x-axis';
import { Grid } from '@/components/charts/grid';
import { ChartTooltip } from '@/components/charts/tooltip';

type Point={date:string;used:number;purchased:number;adjusted:number};
export function ActivityChart({data}:{data:Point[]}){
 return <figure className="rounded-xl border bg-white p-5" aria-label="Credit activity for the past 30 days">
  <div className="mb-2 flex items-start justify-between gap-3"><div><h2 className="text-sm font-medium">Credit activity</h2><p className="mt-1 text-[11px] text-slate-500">Credits used, purchased and adjusted · 30 days</p></div><span className="rounded-full bg-slate-50 px-2.5 py-1 text-[9px] text-slate-500">Ledger data</span></div>
  <BarChart data={data} xDataKey="date" className="h-[260px]" animationDuration={700}>
   <Grid horizontal numTicksRows={4}/>
   <Bar dataKey="used" fill="#7868f6"/>
   <Bar dataKey="purchased" fill="#53ad9f"/>
   <Bar dataKey="adjusted" fill="#e4a557"/>
   <BarXAxis maxLabels={6}/><ChartTooltip/>
  </BarChart>
  <div className="mt-1 flex flex-wrap gap-x-5 gap-y-2 text-[10px] text-slate-500"><span><i className="mr-1.5 inline-block size-2 rounded-sm bg-[#7868f6]"/>Used</span><span><i className="mr-1.5 inline-block size-2 rounded-sm bg-[#53ad9f]"/>Purchased</span><span><i className="mr-1.5 inline-block size-2 rounded-sm bg-[#e4a557]"/>Admin adjustments</span></div>
 </figure>
}
