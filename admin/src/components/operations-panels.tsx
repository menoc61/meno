"use client";
import { useCallback, useEffect, useState } from "react";
import { Bell, Check, CircleAlert, Download, RefreshCw, Wallet } from "lucide-react";
import { Alert, AlertDescription } from "./ui/alert";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";

type Notice={id:string;event_type:string;title:string;body:string;created_at:string;is_read:boolean};
type Revenue={currency:string;gross:number;refunds:number;net:number;credits:number;purchases:number};
type Finance={
 revenue:Revenue[];credits_used:number;credits_reserved:number;active_sessions:number;
 supplier_cost:{status:string;measured_usd_cents:number|null;estimated_usd_cents:number|null;explanation:string};
 reconciliation:{provider:string;currency:string;status:string;count:number;amount:number}[];
 provider_balance:{balance_credits:number;alert_threshold:number;observation_source:string;source_reference:string;observed_at:string;notes:string}|null;
};
async function request<T>(path:string,method='GET',body?:unknown,key?:string):Promise<T>{
 const response=await fetch('/api/control/'+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},...(body?{body:JSON.stringify(body)}:{})});
 if(response.status===204)return undefined as T;const data=await response.json();if(!response.ok)throw new Error(data.error??'The operation failed');return data;
}
function dateLabel(value:string){return new Date(value).toLocaleString()}
function dateInputValue(value:Date){const part=(number:number)=>String(number).padStart(2,'0');return `${value.getFullYear()}-${part(value.getMonth()+1)}-${part(value.getDate())}`}
function money(amount:number,currency:string){return currency==='xaf'?amount.toLocaleString()+' XAF':'$'+(amount/100).toFixed(2)+' USD'}

export function AdminFinancePanel(){
 const [data,setData]=useState<Finance|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const today=dateInputValue(new Date()),monthDate=new Date();monthDate.setDate(monthDate.getDate()-29);const monthStart=dateInputValue(monthDate);
 const [from,setFrom]=useState(monthStart),[to,setTo]=useState(today),[exporting,setExporting]=useState(false);
 const [balance,setBalance]=useState(''),[threshold,setThreshold]=useState(''),[reference,setReference]=useState(''),[notes,setNotes]=useState('');
 const load=useCallback(async()=>{setLoading(true);setError('');try{setData(await request<Finance>('finance'))}catch(e){setError(e instanceof Error?e.message:'Could not load finance data')}finally{setLoading(false)}},[]);
 useEffect(()=>{void load()},[load]);
 async function saveSnapshot(e:React.FormEvent){e.preventDefault();setError('');setNotice('');try{
  await request('provider-balance/snapshot','POST',{balance_credits:Number(balance),alert_threshold:Number(threshold),reference,notes},crypto.randomUUID());
  setNotice('Provider statement recorded as a manual observation.');setBalance('');setReference('');setNotes('');await load();
 }catch(e){setError(e instanceof Error?e.message:'Could not record balance')}}
 async function downloadReport(){setError('');setNotice('');setExporting(true);try{
  const response=await fetch(`/api/control/finance/export?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
  if(!response.ok){const body=await response.json().catch(()=>null);throw new Error(body?.error??'Could not download finance report')}
  const blob=await response.blob(),url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download=`meno-finance-${from}-to-${to}.csv`;anchor.hidden=true;document.body.append(anchor);anchor.click();anchor.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);setNotice('Finance report downloaded. Amounts are in minor currency units (USD cents or whole XAF).');
 }catch(e){setError(e instanceof Error?e.message:'Could not download finance report')}finally{setExporting(false)}}
 return <div className="space-y-6">
  {error&&<Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}{notice&&<Alert role="status"><AlertDescription>{notice}</AlertDescription></Alert>}
  <Card className="shadow-none"><CardContent className="flex flex-col gap-4 p-5 md:flex-row md:items-end md:justify-between"><div><p className="text-sm font-medium">Finance activity export</p><p className="mt-1 text-xs text-muted-foreground">Payments, refunds, settled usage and credit adjustments. Maximum 367 days and 10,000 records; amounts use USD cents or whole XAF.</p></div><div className="flex flex-col gap-3 sm:flex-row sm:items-end"><div><Label htmlFor="finance-from">From</Label><Input id="finance-from" type="date" value={from} max={to} onChange={e=>setFrom(e.target.value)}/></div><div><Label htmlFor="finance-to">To</Label><Input id="finance-to" type="date" value={to} min={from} onChange={e=>setTo(e.target.value)}/></div><Button onClick={()=>void downloadReport()} disabled={exporting||!from||!to||from>to}><Download size={14} className={exporting?'animate-pulse':''}/>{exporting?'Preparing…':'Download CSV'}</Button></div></CardContent></Card>
  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
   {(data?.revenue??[]).map(r=><Card key={r.currency} className="shadow-none"><CardContent className="p-5"><p className="text-xs text-muted-foreground">Net revenue · {r.currency.toUpperCase()}</p><strong className="mt-3 block text-2xl font-semibold">{money(r.net,r.currency)}</strong><p className="mt-2 text-[10px] text-muted-foreground">{money(r.gross,r.currency)} gross · {money(r.refunds,r.currency)} refunded</p><p className="mt-1 text-[10px] text-muted-foreground">{r.purchases.toLocaleString()} payments · {r.credits.toLocaleString()} net credits sold</p></CardContent></Card>)}
   <Card className="shadow-none"><CardContent className="p-5"><p className="text-xs text-muted-foreground">Settled Meno credits</p><strong className="mt-3 block text-2xl font-semibold">{(data?.credits_used??0).toLocaleString()}</strong><p className="mt-2 text-[10px] text-muted-foreground">{(data?.credits_reserved??0).toLocaleString()} reserved · {data?.active_sessions??0} open reservations</p></CardContent></Card>
   <Card className="shadow-none"><CardContent className="p-5"><p className="text-xs text-muted-foreground">Supplier cost</p><strong className="mt-3 block text-lg font-semibold">Not measured</strong><p className="mt-2 text-[10px] leading-5 text-muted-foreground">{data?.supplier_cost.explanation??'No reconciled supplier usage yet.'}</p></CardContent></Card>
  </div>
  <div className="grid gap-6 xl:grid-cols-2">
   <Card className="shadow-none"><CardHeader><div className="flex items-center justify-between"><div><CardTitle className="text-sm">Supplier balance observations</CardTitle><CardDescription className="mt-2 text-xs">Operator-entered statements only; this is not a live provider API balance.</CardDescription></div><Button variant="outline" size="sm" disabled={loading} onClick={()=>void load()}><RefreshCw size={13} className={loading?'animate-spin':''}/>Refresh</Button></div></CardHeader><CardContent>
    {data?.provider_balance?<div className="mb-5 rounded-lg border bg-slate-50 p-4"><div className="flex items-center justify-between"><strong className="text-xl">{data.provider_balance.balance_credits.toLocaleString()} provider credits</strong><Badge variant="outline">MANUAL STATEMENT</Badge></div><p className="mt-2 text-[10px] text-muted-foreground">Alert threshold {data.provider_balance.alert_threshold.toLocaleString()} · {data.provider_balance.source_reference}</p><p className="mt-1 text-[10px] text-muted-foreground">{dateLabel(data.provider_balance.observed_at)} · {data.provider_balance.notes}</p></div>:<p className="mb-5 text-xs text-muted-foreground">No provider balance has been recorded.</p>}
    <form onSubmit={saveSnapshot} className="grid gap-4 sm:grid-cols-2"><div><Label htmlFor="supplier-balance">Provider credits observed</Label><Input id="supplier-balance" required type="number" min="0" value={balance} onChange={e=>setBalance(e.target.value)}/></div><div><Label htmlFor="supplier-threshold">Alert threshold</Label><Input id="supplier-threshold" required type="number" min="0" value={threshold} onChange={e=>setThreshold(e.target.value)}/></div><div className="sm:col-span-2"><Label htmlFor="supplier-reference">Statement/reference</Label><Input id="supplier-reference" required value={reference} maxLength={160} onChange={e=>setReference(e.target.value)} placeholder="Provider dashboard date or statement ID"/></div><div className="sm:col-span-2"><Label htmlFor="supplier-notes">Observation notes</Label><Textarea id="supplier-notes" required value={notes} maxLength={500} onChange={e=>setNotes(e.target.value)} placeholder="Who checked it and where?"/></div><Button className="sm:col-span-2" disabled={loading||!balance||!threshold||reference.trim().length<3||notes.trim().length<1}><Wallet size={14}/>Record manual statement</Button></form>
   </CardContent></Card>
   <Card className="shadow-none"><CardHeader><CardTitle className="text-sm">Payment reconciliation queue</CardTitle><CardDescription className="text-xs">Persisted payment states that still need operator review.</CardDescription></CardHeader><CardContent>
    {data?.reconciliation.length?data.reconciliation.map((r,i)=><div key={r.provider+'-'+r.currency+'-'+r.status+'-'+i} className="flex items-center gap-3 border-b py-4 text-xs"><CircleAlert size={15} className={r.status==='failed'?'text-rose-500':'text-amber-500'}/><span className="capitalize">{r.provider.replace('_',' ')} · {r.currency.toUpperCase()}</span><Badge variant="outline">{r.status}</Badge><span className="ml-auto text-right text-muted-foreground">{r.count} · {money(r.amount,r.currency)}</span></div>):<div className="py-8 text-center text-xs text-muted-foreground">No non-final payment states to review.</div>}
    <p className="mt-5 text-[10px] leading-5 text-muted-foreground">Status totals are not proof of provider settlement. Customer refunds and supplier cost remain separate records.</p>
   </CardContent></Card>
  </div>
 </div>;
}

export function AdminNotificationsPanel(){
 const [rows,setRows]=useState<Notice[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{setBusy(true);setError('');try{setRows((await request<{notifications:Notice[]}>('notifications')).notifications)}catch(e){setError(e instanceof Error?e.message:'Could not load notifications')}finally{setBusy(false)}},[]);
 useEffect(()=>{void load();const timer=window.setInterval(()=>void load(),60_000);return()=>window.clearInterval(timer)},[load]);
 async function mark(id:string){try{await request('notifications/'+id+'/read','POST',{});setRows(current=>current.map(n=>n.id===id?{...n,is_read:true}:n))}catch(e){setError(e instanceof Error?e.message:'Could not update notification')}}
 return <Card className="shadow-none"><CardHeader><div className="flex items-center justify-between"><div><CardTitle className="text-sm">Persisted operations inbox</CardTitle><CardDescription className="mt-2 text-xs">{rows.filter(n=>!n.is_read).length} unread · auto refreshes every minute. Payment reconciliation, credit use, refunds, provider balance and client-reported session issues.</CardDescription></div><Button variant="outline" size="sm" disabled={busy} onClick={()=>void load()}><RefreshCw size={13} className={busy?'animate-spin':''}/>Refresh</Button></div></CardHeader><CardContent>
  {error&&<Alert variant="destructive" className="mb-4"><AlertDescription>{error}</AlertDescription></Alert>}
  {rows.length?rows.map(n=><div key={n.id} className={'flex gap-3 border-b py-4 '+(n.is_read?'opacity-60':'')}><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border bg-slate-50 text-slate-500"><Bell size={15}/></span><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><strong className="text-xs">{n.title}</strong><Badge variant="outline">{n.event_type.replaceAll('_',' ')}</Badge>{!n.is_read&&<span className="h-1.5 w-1.5 rounded-full bg-blue-500"/>}</div><p className="mt-1 text-[11px] leading-5 text-muted-foreground">{n.body}</p><time className="mt-2 block text-[10px] text-muted-foreground">{dateLabel(n.created_at)}</time></div>{!n.is_read&&<Button variant="ghost" size="icon" aria-label="Mark notification read" onClick={()=>void mark(n.id)}><Check size={15}/></Button>}</div>):<p className="py-14 text-center text-xs text-muted-foreground">No notifications have been recorded.</p>}
 </CardContent></Card>;
}

type Activity={id:string;event_type:string;status:string;description:string;credits_delta:number|null;amount:number|null;currency:string|null;reference:string|null;created_at:string};
export function AccountFinancePanel({accountId,onUpdated}:{accountId:string;onUpdated:()=>void}){
 const [activity,setActivity]=useState<Activity[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [method,setMethod]=useState('card'),[currency,setCurrency]=useState('usd'),[amount,setAmount]=useState(''),[credits,setCredits]=useState(''),[reference,setReference]=useState(''),[verification,setVerification]=useState(''),[reason,setReason]=useState('');
 const [purchaseId,setPurchaseId]=useState(''),[refundAmount,setRefundAmount]=useState(''),[refundCredits,setRefundCredits]=useState(''),[refundReference,setRefundReference]=useState(''),[refundVerification,setRefundVerification]=useState(''),[refundReason,setRefundReason]=useState('');
 const load=useCallback(async()=>{setLoading(true);setError('');try{setActivity((await request<{activity:Activity[]}>('accounts/'+accountId+'/finance')).activity)}catch(e){setError(e instanceof Error?e.message:'Could not load customer history')}finally{setLoading(false)}},[accountId]);
 useEffect(()=>{void load()},[load]);
 const purchases=activity.filter(a=>a.event_type==='purchase'&&(a.status==='paid'||a.status==='partially_refunded')&&(a.credits_delta??0)>0);
 async function savePayment(e:React.FormEvent){e.preventDefault();setError('');setNotice('');try{
  await request('manual-payments','POST',{customer_id:accountId,method,currency,amount:Number(amount),credits:Number(credits),reference,verification_note:verification,reason},crypto.randomUUID());
  setNotice('Verified payment and credit grant recorded.');setAmount('');setCredits('');setReference('');setVerification('');setReason('');await load();onUpdated();
 }catch(e){setError(e instanceof Error?e.message:'Could not record payment')}}
 async function saveRefund(e:React.FormEvent){e.preventDefault();setError('');setNotice('');try{
  await request('purchases/'+purchaseId+'/refunds','POST',{amount:Number(refundAmount),credits:Number(refundCredits),reference:refundReference,verification_note:refundVerification,reason:refundReason},crypto.randomUUID());
  setNotice('Completed external refund and wallet credit debit recorded.');setPurchaseId('');setRefundAmount('');setRefundCredits('');setRefundReference('');setRefundVerification('');setRefundReason('');await load();onUpdated();
 }catch(e){setError(e instanceof Error?e.message:'Could not record refund')}}
 return <div className="space-y-5">
  {error&&<Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}{notice&&<Alert role="status"><AlertDescription>{notice}</AlertDescription></Alert>}
  <Card className="shadow-none"><CardHeader><CardTitle className="text-sm">Payment and usage history</CardTitle><CardDescription className="text-xs">Customer-linked purchases, refunds, settled sessions and adjustments.</CardDescription></CardHeader><CardContent>
   {activity.length?activity.slice(0,20).map(a=><div key={a.event_type+'-'+a.id} className="flex flex-wrap items-center gap-2 border-b py-3 text-[11px]"><span className="font-medium">{a.description}</span><Badge variant="outline">{a.status}</Badge>{a.credits_delta!==null&&<span>{a.credits_delta>0?'+':''}{a.credits_delta.toLocaleString()} credits</span>}{a.amount!==null&&a.currency&&<span>{money(a.amount,a.currency)}</span>}<time className="ml-auto text-[9px] text-muted-foreground">{dateLabel(a.created_at)}</time>{a.reference&&<code className="basis-full truncate text-[9px] text-muted-foreground">{a.reference}</code>}</div>):<p className="py-8 text-center text-xs text-muted-foreground">{loading?'Loading history…':'No payment or settled usage history.'}</p>}
  </CardContent></Card>
  <div className="grid gap-5 xl:grid-cols-2">
   <Card className="shadow-none"><CardHeader><CardTitle className="text-sm">Record verified card or bank payment</CardTitle><CardDescription className="text-xs">Confirm funds outside Meno first. Never enter card or bank credentials here.</CardDescription></CardHeader><CardContent><form onSubmit={savePayment} className="space-y-3">
    <div className="grid grid-cols-2 gap-3"><div><Label htmlFor="manual-method">Method</Label><select id="manual-method" value={method} onChange={e=>setMethod(e.target.value)} className="mt-2 h-10 w-full rounded-md border bg-white px-3 text-sm"><option value="card">Card</option><option value="bank_transfer">Bank transfer</option></select></div><div><Label htmlFor="manual-currency">Currency</Label><select id="manual-currency" value={currency} onChange={e=>setCurrency(e.target.value)} className="mt-2 h-10 w-full rounded-md border bg-white px-3 text-sm"><option value="usd">USD</option><option value="xaf">XAF</option></select></div></div>
    <div className="grid grid-cols-2 gap-3"><div><Label htmlFor="manual-amount">Amount {currency==='usd'?'in USD cents':'in whole XAF'}</Label><Input id="manual-amount" required type="number" min="1" value={amount} onChange={e=>setAmount(e.target.value)}/></div><div><Label htmlFor="manual-credits">Meno credits granted</Label><Input id="manual-credits" required type="number" min="1" value={credits} onChange={e=>setCredits(e.target.value)}/></div></div>
    <div><Label htmlFor="manual-reference">External transaction reference</Label><Input id="manual-reference" required minLength={3} maxLength={160} value={reference} onChange={e=>setReference(e.target.value)}/></div>
    <div><Label htmlFor="manual-proof">Verification evidence note</Label><Textarea id="manual-proof" required maxLength={1000} value={verification} onChange={e=>setVerification(e.target.value)} placeholder="Provider receipt/reference checked"/></div>
    <div><Label htmlFor="manual-reason">Reason</Label><Textarea id="manual-reason" required minLength={5} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></div>
    <Button disabled={loading||!amount||!credits||reference.trim().length<3||verification.trim().length<1||reason.trim().length<5}><Check size={14}/>Record payment and grant</Button>
   </form></CardContent></Card>
   <Card className="shadow-none"><CardHeader><CardTitle className="text-sm">Record a completed refund</CardTitle><CardDescription className="text-xs">Refund in the payment provider first. Meno stores evidence and removes the matching available credits.</CardDescription></CardHeader><CardContent><form onSubmit={saveRefund} className="space-y-3">
    <div><Label htmlFor="refund-purchase">Purchase</Label><select id="refund-purchase" required value={purchaseId} onChange={e=>{setPurchaseId(e.target.value);const selected=purchases.find(p=>p.id===e.target.value);setCurrency(selected?.currency??'usd')}} className="mt-2 h-10 w-full rounded-md border bg-white px-3 text-sm"><option value="">Choose a refundable purchase</option>{purchases.map(p=><option key={p.id} value={p.id}>{dateLabel(p.created_at)} · {(p.credits_delta??0).toLocaleString()} credits · {p.amount!==null&&p.currency?money(p.amount,p.currency):p.status}</option>)}</select></div>
    <div className="grid grid-cols-2 gap-3"><div><Label htmlFor="refund-amount">Refund amount {currency==='usd'?'in USD cents':'in XAF'}</Label><Input id="refund-amount" required type="number" min="1" value={refundAmount} onChange={e=>setRefundAmount(e.target.value)}/></div><div><Label htmlFor="refund-credits">Credits to remove</Label><Input id="refund-credits" required type="number" min="1" value={refundCredits} onChange={e=>setRefundCredits(e.target.value)}/></div></div>
    <div><Label htmlFor="refund-reference">Provider refund reference</Label><Input id="refund-reference" required minLength={3} maxLength={160} value={refundReference} onChange={e=>setRefundReference(e.target.value)}/></div>
    <div><Label htmlFor="refund-proof">Verification evidence note</Label><Textarea id="refund-proof" required maxLength={1000} value={refundVerification} onChange={e=>setRefundVerification(e.target.value)}/></div>
    <div><Label htmlFor="refund-reason">Reason</Label><Textarea id="refund-reason" required minLength={5} maxLength={500} value={refundReason} onChange={e=>setRefundReason(e.target.value)}/></div>
    <Button variant="outline" disabled={!purchaseId||!refundAmount||!refundCredits||refundReference.trim().length<3||refundVerification.trim().length<1||refundReason.trim().length<5}>Record completed refund</Button>
   </form></CardContent></Card>
  </div>
 </div>;
}
