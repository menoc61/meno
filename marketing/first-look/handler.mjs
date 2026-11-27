const response=(message,status)=>Response.json({message},{status,headers:{'Cache-Control':'no-store'}});
export async function verifyTurnstile(fields,config,remoteIp=''){
  if(!config?.siteKey||!config?.secretKey)return true;
  const token=fields.get('cf-turnstile-response');
  if(!token)return false;
  try{
    const result=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:config.secretKey,response:token,remoteip:remoteIp})});
    const data=await result.json();
    return result.ok&&data.success===true;
  }catch{return false}
}
export async function submit(request,save,turnstile){
  if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}});
  if(request.headers.get('Origin')!==new URL(request.url).origin)return response('Unrecognized origin',403);
  if(request.headers.get('Content-Type')?.split(';')[0]!=='application/x-www-form-urlencoded')return response('Unsupported form format',415);
  const reader=request.body?.getReader();
  if(!reader)return response('Missing form',400);
  const decoder=new TextDecoder();
  let length=0,text='';
  while(true){
    const {done,value}=await reader.read();
    if(done)break;
    length+=value.length;
    if(length>20000){await reader.cancel();return response('Form too large',413)}
    text+=decoder.decode(value,{stream:true});
  }
  const fields=new URLSearchParams(text+decoder.decode());
  if(fields.get('website'))return response('Interest recorded',200);
  if(!await verifyTurnstile(fields,turnstile,request.headers.get('CF-Connecting-IP')||''))return response('Please complete the verification and try again.',403);
  const email=(fields.get('email')||'').trim().toLowerCase();
  const interest=(fields.get('interest')||'').trim();
  if(interest&&!['Calls','Streaming','Recording','Exploring'].includes(interest))return response('Choose a valid interest.',400);
  const note=(fields.get('feedback')||'').trim();
  const feedback=interest?`Interest: ${interest}${note?` — ${note}`:''}`:note;
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||feedback.length>1500||fields.get('consent')!=='on')return response('Check email, feedback length and consent.',400);
  try{await save(email,feedback)}catch{return response('Service unavailable',503)}
  if(request.headers.get('accept')?.includes('text/html'))return new Response('<!doctype html><meta name="viewport" content="width=device-width"><title>MenoSwap launch list</title><main><h1>Thank you.</h1><p>Your interest has been recorded.</p><a href="/">Return to MenoSwap</a></main>',{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}});
  return response('Interest recorded',200);
}
export async function submitContact(request,save,turnstile){
  if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}});
  if(request.headers.get('Origin')!==new URL(request.url).origin)return response('Unrecognized origin',403);
  if(request.headers.get('Content-Type')?.split(';')[0]!=='application/x-www-form-urlencoded')return response('Unsupported form format',415);
  const raw=await request.text();
  if(raw.length>10000)return response('Form too large',413);
  const fields=new URLSearchParams(raw);
  if(fields.get('website'))return response('Message received',200);
  if(!await verifyTurnstile(fields,turnstile,request.headers.get('CF-Connecting-IP')||''))return response('Please complete the verification and try again.',403);
  const name=(fields.get('name')||'').trim(),email=(fields.get('email')||'').trim().toLowerCase(),message=(fields.get('message')||'').trim(),topic=(fields.get('topic')||'').trim();
  if(!['Product','Partnership','Sponsorship','Support','Privacy'].includes(topic)||!name||name.length>120||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||message.length<10||message.length>3900||fields.get('consent')!=='on')return response('Check your topic, name, email, message and consent.',400);
  try{await save(name,email,`[${topic}] ${message}`)}catch{return response('Service unavailable',503)}
  return response('Message received',200);
}
export const joinSQL="INSERT INTO launch_interest(email,consent_version) VALUES(?, 'launch-1') ON CONFLICT DO NOTHING";
export const feedbackSQL="INSERT INTO launch_feedback(email,feedback) VALUES(?,?) ON CONFLICT DO NOTHING";
