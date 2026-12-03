import {readFile,readdir,writeFile,mkdir,cp} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {renderThirdPartyNoticesPage} from '../../scripts/third-party-notices.mjs';
import {collectNpmLicenseFiles} from '../../scripts/collect-third-party-license-files.mjs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const publicFiles={};
const mime={css:'text/css',html:'text/html',js:'text/javascript',woff2:'font/woff2',webp:'image/webp',jpg:'image/jpeg',svg:'image/svg+xml',mp4:'video/mp4',vtt:'text/vtt',zip:'application/zip',md:'text/markdown; charset=utf-8',txt:'text/plain; charset=utf-8',json:'application/json; charset=utf-8'};
for(const name of await readdir('public')){
 const data=await readFile('public/'+name);
 publicFiles[name]=[mime[name.split('.').pop()],data.toString('base64')];
}
const noticeMarkdown=await readFile('../../THIRD_PARTY_NOTICES.md','utf8');
const licenseNames=[...(await readdir('../../docs/licenses')).filter(name=>name.endsWith('.txt')),'stageshow-MIT.txt'];
publicFiles['third-party-notices.html']=[mime.html,Buffer.from(renderThirdPartyNoticesPage(noticeMarkdown,licenseNames,{brandImage:'/menocorp-header-dark.svg',brandAlt:'Meno Corp',brandName:''})).toString('base64')];
publicFiles['notices/THIRD_PARTY_NOTICES.md']=[mime.md,Buffer.from(noticeMarkdown).toString('base64')];
for(const name of licenseNames){
 const data=await readFile(name==='stageshow-MIT.txt'?'../../.agents/skills/stageshow/LICENSE':'../../docs/licenses/'+name);
 publicFiles['notices/licenses/'+name]=[mime.txt,data.toString('base64')];
}
const repositoryRoot=resolve(fileURLToPath(new URL('../../',import.meta.url)));
const npmLicensePackages=await collectNpmLicenseFiles(repositoryRoot);
const npmLicenseIndex={source:'package-lock.json and installed package license files',packages:npmLicensePackages.map(({name,version,license,files,missing})=>({name,version,license,files:files.map(file=>file.path),...(missing?{missing}:{})}))};
publicFiles['notices/licenses/npm/index.json']=[mime.json,Buffer.from(JSON.stringify(npmLicenseIndex,null,2)).toString('base64')];
for(const pkg of npmLicensePackages)for(const file of pkg.files){
 const data=await readFile(file.source);
 const extension=file.source.split('.').pop().toLowerCase();
 publicFiles['notices/licenses/'+file.path]=[mime[extension]||'text/plain; charset=utf-8',data.toString('base64')];
}
await mkdir('dist/server',{recursive:true});
if(existsSync('.openai'))await cp('.openai','dist/.openai',{recursive:true});
await writeFile('dist/server/index.js','const files='+JSON.stringify(publicFiles)+';\n'+await readFile('worker-body.txt','utf8'));
