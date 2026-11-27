import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {existsSync} from 'node:fs';
import {connect} from 'node:net';
import {resolve} from 'node:path';

// Dedicated local test database only: the scenarios create and promote fixture users.
for(const variable of ['DATABASE_URL','REDIS_URL','MENO_TEST_DB_CONTAINER']){
  if(!process.env[variable])throw new Error(`${variable} is required for integration tests`);
}
const binary=resolve('target/debug/meno-backend'+(process.platform==='win32'?'.exe':''));
if(!existsSync(binary)||!existsSync('admin/.next/standalone/server.js')||!existsSync('dist/index.html'))throw new Error('Build the Rust backend, Next admin and Vite studio first');
const ports=[1420,3001,4318];
for(const port of ports){
  const occupied=await new Promise(resolve=>{const socket=connect({host:'127.0.0.1',port});socket.once('connect',()=>{socket.destroy();resolve(true)});socket.once('error',()=>resolve(false))});
  if(occupied)throw new Error(`Port ${port} is already in use. Stop your development services before testing.`);
}
const services=[];
const webhookSecret = 'whsec_' + randomBytes(32).toString('hex');
function launch(command,args,env){const child=spawn(command,args,{stdio:'inherit',env:{...process.env,...env}});services.push(child);return child;}
function stop(){for(const service of services)if(service.exitCode===null)service.kill('SIGTERM');}
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{stop();process.exit(130)});
async function ready(url){
  const deadline=Date.now()+45000;
  while(Date.now()<deadline){
    if(services.some(child=>child.exitCode!==null))throw new Error('A test service exited before becoming ready');
    try{if((await fetch(url,{signal:AbortSignal.timeout(1000)})).ok)return}catch{}
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  throw new Error(`Test service timed out: ${url}`);
}
let status=1;
try{
  launch(binary,[],{JWT_SECRET:randomBytes(32).toString('hex'),MENO_SECRETS_MASTER_KEY:randomBytes(32).toString('hex'),MENO_LICENSE_SIGNING_KEY:randomBytes(32).toString('hex'),MENO_ENV:'development',MENO_HTTP_BIND:'127.0.0.1:4318',MENO_GRPC_BIND:'127.0.0.1:4319',MENO_LOCAL_TOKEN_BROKER:'0',STRIPE_SECRET_KEY:'',STRIPE_WEBHOOK_SECRET:webhookSecret,MENO_PUBLIC_ORIGIN:'',DECART_API_KEY:''});
  await ready('http://127.0.0.1:4318/health');
  launch(process.execPath,['admin/scripts/start.mjs'],{MENO_API_ORIGIN:'http://127.0.0.1:4318',MENO_ADMIN_ORIGIN:'http://localhost:3001',MENO_ADMIN_SESSION_KEY:randomBytes(32).toString('hex'),MENO_LOCAL_EVALUATION:'1',MENO_BIND_HOST:'127.0.0.1',PORT:'3001'});
  await ready('http://127.0.0.1:3001/api/health');
  launch(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','1420','--strictPort'],{});
  await ready('http://127.0.0.1:1420');
  const tests=launch(process.execPath,['node_modules/@playwright/test/cli.js','test',...process.argv.slice(2)],{MENO_NEXT_INTEGRATION:'1',MENO_TEST_WEBHOOK_SECRET:webhookSecret,MENO_TEST_DB_NAME:process.env.MENO_TEST_DB_NAME??decodeURIComponent(new URL(process.env.DATABASE_URL).pathname.slice(1))});
  status=await new Promise((resolve,reject)=>{tests.once('exit',code=>resolve(code??1));tests.once('error',reject)});
}catch(error){console.error(error.message);status=1;}finally{stop();}
process.exitCode=status;
