import 'server-only';
import {createClient} from 'redis';
let pending:ReturnType<typeof connect>|undefined;
async function connect(){const url=process.env.REDIS_URL;if(!url)throw new Error('Session store is not configured');const client=createClient({url,socket:{connectTimeout:4000,reconnectStrategy:retries=>retries<3?250:false}});client.on('error',()=>{});await client.connect();return client}
export async function redis(){if(!pending)pending=connect().catch(e=>{pending=undefined;throw e});return pending}
