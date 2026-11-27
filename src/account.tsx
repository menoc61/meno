import {createContext,useContext,useState,type ReactNode} from 'react';
import {command,desktop} from './realtime';
export type Profile={id:string;email:string;role:'user'|'admin';balance:{available:number;reserved:number;version:number};license:{active:boolean;seats:number;version:number}|null;devices:{id:string;name:string}[]};
let access='',refresh='';
export async function api<T>(path:string,method='GET',body?:unknown,key?:string):Promise<T>{
 if(desktop)return command<T>('backend_request',{path,method,body:body??null,idempotencyKey:key??null});
 let response=await fetch(path,{method,headers:{...(access?{Authorization:`Bearer ${access}`} :{}),...(body?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},...(body?{body:JSON.stringify(body)}:{})});
 if(response.status===401&&refresh&&!path.includes('/auth/')){
 const updated=await fetch('/api/v1/auth/refresh',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({refresh_token:refresh})});
 if(updated.ok){const tokens=await updated.json();access=tokens.access_token;refresh=tokens.refresh_token;response=await fetch(path,{method,headers:{Authorization:`Bearer ${access}`,...(body?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},...(body?{body:JSON.stringify(body)}:{})});}
 }
 if(response.status!==204&&!response.headers.get('content-type')?.includes('application/json'))throw new Error('Account services are unavailable in this preview. You can still explore the free local camera.');
 if(!response.ok){let error='Service temporarily unavailable. Please try again.';try{const value=await response.json();if(typeof value.error==='string')error=value.error}catch{}throw new Error(error)}
 if(response.status===204)return undefined as T;return response.json();
}
type Account={profile:Profile|null;reload:()=>Promise<void>;signIn:(email:string,password:string,register:boolean)=>Promise<void>;signOut:()=>void};
const Context=createContext<Account>(null!);
export function AccountProvider({children}:{children:ReactNode}){
 const [profile,setProfile]=useState<Profile|null>(null);
 async function reload(){setProfile(await api<Profile>('/api/v1/me'))}
 async function signIn(email:string,password:string,register:boolean){const tokens=await api<{access_token:string;refresh_token:string}>(`/api/v1/auth/${register?'register':'login'}`,'POST',{email,password});if(desktop)await command('save_account_session',{accessToken:tokens.access_token,refreshToken:tokens.refresh_token});else{access=tokens.access_token;refresh=tokens.refresh_token}await reload()}
 function signOut(){access='';refresh='';setProfile(null);if(desktop)void command('delete_account_session').catch(()=>{})}
 return <Context.Provider value={{profile,reload,signIn,signOut}}>{children}</Context.Provider>
}
export function useAccount(){return useContext(Context)}
