import {existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import worker from './dist/server/index.js';
if(existsSync('.env'))process.loadEnvFile('.env');
const port=Number(process.env.PORT||4174);
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('PORT must be a valid TCP port.');
const origin=process.env.PUBLIC_ORIGIN||'http://localhost:'+port;
createServer(async(req,res)=>{
 try{
  const request=new Request(new URL(req.url,origin),{method:req.method,headers:req.headers,body:['GET','HEAD'].includes(req.method)?undefined:Readable.toWeb(req),duplex:'half'});
  const result=await worker.fetch(request,{CONTACT_EMAIL:process.env.CONTACT_EMAIL});
  res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));
 }catch{res.writeHead(500);res.end()}
}).listen(port,process.env.HOST||'127.0.0.1',()=>console.log('MenoSwap launch page at '+origin));
