let canvas:OffscreenCanvas|undefined;
let sequence=0;
self.onmessage=(event:MessageEvent<ImageBitmap>)=>{
 const bitmap=event.data;
 try{
 const {width,height}=bitmap;
 if(!width||!height||width>1920||height>1080)throw new Error('Unsupported output dimensions');
 if(!canvas||canvas.width!==width||canvas.height!==height)canvas=new OffscreenCanvas(width,height);
 const context=canvas.getContext('2d',{willReadFrequently:true})!;
 context.drawImage(bitmap,0,0);
 const pixels=context.getImageData(0,0,width,height).data;
 const buffer=new ArrayBuffer(12+pixels.byteLength);const view=new DataView(buffer);
 view.setUint32(0,width,true);view.setUint32(4,height,true);view.setUint32(8,sequence++,true);
 new Uint8Array(buffer,12).set(pixels);
 self.postMessage(buffer,{transfer:[buffer]});
 }catch{self.postMessage({error:'Could not convert output frame'});}finally{bitmap.close();}
};
