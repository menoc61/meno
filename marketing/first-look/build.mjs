import {readFile,readdir,writeFile,mkdir,cp} from 'node:fs/promises';
import {existsSync} from 'node:fs';
const publicFiles={};
const mime={css:'text/css',html:'text/html',js:'text/javascript',woff2:'font/woff2',webp:'image/webp',jpg:'image/jpeg',svg:'image/svg+xml',mp4:'video/mp4',vtt:'text/vtt',zip:'application/zip'};
for(const name of await readdir('public')){
 const data=await readFile('public/'+name);
 publicFiles[name]=[mime[name.split('.').pop()],data.toString('base64')];
}
const handler=await readFile('handler.mjs','utf8');
await mkdir('dist/server',{recursive:true});
if(existsSync('.openai'))await cp('.openai','dist/.openai',{recursive:true});
await cp('drizzle','dist/drizzle',{recursive:true});
await writeFile('dist/server/index.js',handler+'\nconst files='+JSON.stringify(publicFiles)+';\n'+await readFile('worker-body.txt','utf8'));
