import {command,desktop} from './realtime';
export async function startVirtualOutput(video:HTMLVideoElement,device:string,onError:(message:string)=>void):Promise<()=>void>{
 const {videoWidth:width,videoHeight:height}=video;
 if(!width||!height)throw new Error('Wait for the first video frame before enabling virtual output.');
 if(!desktop)throw new Error('Virtual camera output is available in the desktop app.');
 const {invoke}=await import('@tauri-apps/api/core');
 await command('start_session',{device,width,height});
 const worker=new Worker(new URL('./frame.worker.ts',import.meta.url),{type:'module'});
 let stopped=false,inflight=false,callback=0;
 const stop=()=>{if(stopped)return;stopped=true;video.cancelVideoFrameCallback(callback);worker.terminate();void command('stop_session').catch(()=>{});};
 worker.onmessage=async(event:MessageEvent<ArrayBuffer|{error:string}>)=>{
 try{
 if(stopped)return;
 if(!(event.data instanceof ArrayBuffer))throw new Error(event.data.error);
 await invoke('output_frame',event.data);
 }catch{stop();onError('Virtual camera output stopped. Check the device format and permissions.');}finally{inflight=false;}
 };
 worker.onerror=()=>{stop();onError('Virtual camera frame worker failed.');};
 const next=()=>{
 if(stopped)return;
 callback=video.requestVideoFrameCallback(()=>{
 next();
 // One outstanding bitmap + IPC call; decoded frames arriving meanwhile are dropped.
 if(inflight||stopped)return;inflight=true;
 createImageBitmap(video).then(bitmap=>{if(stopped){bitmap.close();inflight=false;return;}worker.postMessage(bitmap,[bitmap]);}).catch(()=>{inflight=false;});
 });
 };next();return stop;
}
