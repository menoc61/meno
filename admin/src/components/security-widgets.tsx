'use client';
import {useCallback,useEffect,useState} from 'react';
import {ActiveSessions,type ActiveSession} from '@/components/block/active-sessions';
import {StatusBars} from '@/components/block/status-bars';

export function SecurityWidgets({configured}:{configured:boolean|null}){
 const [sessions,setSessions]=useState<ActiveSession[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const load=useCallback(async()=>{setLoading(true);try{const response=await fetch('/api/auth/sessions',{cache:'no-store'}),value=await response.json();if(!response.ok)throw new Error(value.error??'Sessions could not be loaded');setSessions(value.sessions);setError('')}catch(e){setError(e instanceof Error?e.message:'Sessions could not be loaded')}finally{setLoading(false)}},[]);
 useEffect(()=>{void load()},[load]);
 async function post(body:{action:'revoke';id:string}|{action:'revoke-others'}){const response=await fetch('/api/auth/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),value=await response.json();if(!response.ok)throw new Error(value.error??'Session could not be revoked');await load()}
 const today=new Date().toISOString().slice(0,10);
 return <div className="grid gap-6 xl:grid-cols-2">
  <section className="rounded-xl border bg-white p-5"><div className="mb-3"><h2 className="text-sm font-medium">Configuration status</h2><p className="mt-1 text-[11px] text-slate-500">Current integration settings snapshot. No historical uptime is collected.</p></div><StatusBars label="Launch configuration" current={configured===null?'none':configured?'up':'degraded'} days={[{date:today,status:'none'}]} maxDays={1} minBarWidth={5}/></section>
  <section className="rounded-xl border bg-white p-5"><ActiveSessions sessions={sessions} loading={loading} heading="Administrator sessions" description="Sign out browser sessions you no longer recognize." onRevoke={session=>post({action:'revoke',id:session.id})} onRevokeOthers={()=>post({action:'revoke-others'})}/>{error&&<p role="status" className="mt-3 text-xs text-rose-700">{error}</p>}</section>
 </div>
}
