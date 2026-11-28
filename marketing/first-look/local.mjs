import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import worker from './dist/server/index.js';
process.umask(0o077);
mkdirSync('data',{recursive:true});
const db=new DatabaseSync(process.env.DATABASE_FILE||'data/launch.sqlite');
db.exec(readFileSync('drizzle/0000_interest.sql','utf8'));
db.exec(readFileSync('drizzle/0001_contact.sql','utf8'));
const env={TURNSTILE_SITE_KEY:process.env.TURNSTILE_SITE_KEY,TURNSTILE_SECRET_KEY:process.env.TURNSTILE_SECRET_KEY,DB:{prepare(sql){return {bind(...args){const run=()=>db.prepare(sql).run(...args);run.run=run;return run}}},batch(statements){db.exec('BEGIN');try{for(const run of statements)run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}}};
const port=Number(process.env.PORT||4174);
const origin=process.env.PUBLIC_ORIGIN||'http://localhost:'+port;
createServer(async(req,res)=>{
 try{
  const request=new Request(new URL(req.url,origin),{method:req.method,headers:req.headers,body:['GET','HEAD'].includes(req.method)?undefined:Readable.toWeb(req),duplex:'half'});
  const result=await worker.fetch(request,env);
  res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));
 }catch{res.writeHead(500);res.end()}
}).listen(port,process.env.HOST||'127.0.0.1',()=>console.log('MenoSwap launch page at '+origin));
