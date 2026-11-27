import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {checkOrigin,jsonBody,failure,ServiceError} from '@/lib/security';
import {upstream} from '@/lib/backend';
import {newSession,type Profile} from '@/lib/auth';
import {redis} from '@/lib/redis';
export const runtime='nodejs';
export async function POST(request:NextRequest){try{checkOrigin(request);const input=z.object({email:z.email().max(254),password:z.string().min(1).max(1024)}).safeParse(await jsonBody(request));if(!input.success)throw new ServiceError(400,'Enter a valid email and password');const client=await redis();const allowed=await client.eval("local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",{keys:['meno:admin:login:'+Math.floor(Date.now()/60000)],arguments:[]});if(Number(allowed)>30)throw new ServiceError(429,'Too many sign-in attempts. Please wait.');const tokens=await upstream<{access_token:string;refresh_token:string}>('/api/v1/auth/login',{method:'POST',body:JSON.stringify(input.data)});const profile=await upstream<Profile>('/api/v1/me',{headers:{Authorization:`Bearer ${tokens.access_token}`}});if(profile.role!=='admin'){await upstream('/api/v1/auth/logout',{method:'POST',body:JSON.stringify({refresh_token:tokens.refresh_token})}).catch(()=>{});throw new ServiceError(403,'Administrator access required');}await newSession(tokens.access_token,tokens.refresh_token,profile.id,request.headers.get('user-agent')??'');return NextResponse.json({ok:true},{headers:{'Cache-Control':'no-store'}})}catch(e){return failure(e)}}
