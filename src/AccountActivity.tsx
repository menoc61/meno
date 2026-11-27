import { useCallback, useEffect, useState } from 'react';
import { Bell, Check, History, RefreshCw } from 'lucide-react';
import { api } from './account';
import { csvCell } from './csv';

type Activity={id:string;created_at:string;event_type:string;status:string;description:string;credits_delta:number|null;amount:number|null;currency:string|null;reference:string|null};
type Notification={id:string;event_type:string;title:string;body:string;created_at:string;is_read:boolean};
function time(value:string){return new Date(value).toLocaleString()}
function money(amount:number,currency:string){return currency==='xaf'?amount.toLocaleString()+' XAF':'$'+(amount/100).toFixed(2)+' USD'}
function dateInput(value:Date){const pad=(n:number)=>String(n).padStart(2,'0');return `${value.getFullYear()}-${pad(value.getMonth()+1)}-${pad(value.getDate())}`}
export default function AccountActivity(){
 const [activity,setActivity]=useState<Activity[]>([]),[notifications,setNotifications]=useState<Notification[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const today=dateInput(new Date()),start=new Date();start.setDate(start.getDate()-89);const [from,setFrom]=useState(dateInput(start)),[to,setTo]=useState(today),[exporting,setExporting]=useState(false);
 const load=useCallback(async()=>{setLoading(true);setError('');try{
  const [history,inbox]=await Promise.all([api<{activity:Activity[]}>('/api/v1/me/activity'),api<{notifications:Notification[]}>('/api/v1/me/notifications')]);
  setActivity(history.activity);setNotifications(inbox.notifications);
 }catch(e){setError(e instanceof Error?e.message:'Account activity is temporarily unavailable.')}finally{setLoading(false)}},[]);
 useEffect(()=>{void load()},[load]);
 async function markRead(id:string){try{await api('/api/v1/me/notifications/'+id+'/read','POST',{});setNotifications(rows=>rows.map(item=>item.id===id?{...item,is_read:true}:item))}catch{setError('Could not update your notification. Refresh and try again.')}}
 async function downloadStatement(){setExporting(true);setError('');try{
  const report=await api<{from:string;to:string;records:Activity[]}>(`/api/v1/me/activity/export?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
  const columns=['created_at','event_type','description','status','amount_minor','currency','credits_delta','reference'];
  const lines=[columns.join(','),...report.records.map(row=>{
   const values:Record<string,unknown>={created_at:row.created_at,event_type:row.event_type,description:row.description,status:row.status,amount_minor:row.amount,currency:row.currency,credits_delta:row.credits_delta,reference:row.reference};
   return columns.map(column=>csvCell(values[column])).join(',');
  })];
  const blob=new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download=`meno-statement-${report.from}-to-${report.to}.csv`;anchor.hidden=true;document.body.append(anchor);anchor.click();anchor.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 }catch(e){setError(e instanceof Error?e.message:'Could not download your statement')}finally{setExporting(false)}}
 return <section className="account-activity" aria-label="Account activity and notifications">
  <div className="account-activity-heading"><div><span><History size={14}/>Activity & notifications</span><small>Saved to your Meno account</small></div><button type="button" aria-label="Refresh account activity" disabled={loading} onClick={()=>void load()}><RefreshCw size={14} className={loading?'spin':''}/></button></div>
  {error&&<p className="account-activity-error" role="status">{error}</p>}
  <div className="account-statement-actions"><p>Download all recorded activity for up to 367 days. Payment amounts use USD cents or whole XAF.</p><label>From<input aria-label="Statement from" type="date" value={from} max={to} onChange={e=>setFrom(e.target.value)}/></label><label>To<input aria-label="Statement to" type="date" value={to} min={from} onChange={e=>setTo(e.target.value)}/></label><button type="button" disabled={exporting||!from||!to||from>to} onClick={()=>void downloadStatement()}>{exporting?'Preparing…':'Download statement'}</button></div>
  {notifications.length>0&&<div className="account-notifications">{notifications.slice(0,5).map(item=><div key={item.id} className={item.is_read?'account-notification read':'account-notification'}><Bell size={14}/><div><strong>{item.title}</strong><p>{item.body}</p><small>{time(item.created_at)}</small></div>{!item.is_read&&<button type="button" aria-label="Mark notification read" onClick={()=>void markRead(item.id)}><Check size={13}/></button>}</div>)}</div>}
  <div className="account-activity-list">{activity.slice(0,8).map(item=><div className="account-activity-row" key={item.event_type+'-'+item.id}><span className="account-activity-dot"/><div><strong>{item.description}</strong><small>{time(item.created_at)} · {item.status}</small></div><b>{item.credits_delta!==null?(item.credits_delta>0?'+':'')+item.credits_delta.toLocaleString()+' cr':item.amount!==null&&item.currency?money(item.amount,item.currency):''}</b></div>)}
   {!loading&&!activity.length&&!notifications.length&&<p className="account-activity-empty">No purchases or session activity yet.</p>}
  </div>
 </section>;
}
