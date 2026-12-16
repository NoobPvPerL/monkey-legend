// After npm run build, run: node tools/package-offline.mjs /path/to/new-file.html
// The result is an independent file:// game. No gateway, socket connection, or database credentials.
import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {offlineSource} from './build-offline.mjs';

if(!process.argv[2]||!process.argv[2].endsWith('.html'))throw Error('请指定新的 .html 文件名');
const file=resolve(process.argv[2]);
const worker=await offlineSource();
const output=await build({
 stdin:{contents:`
  import {createRoot} from 'react-dom/client';
  import LocalTable from './LocalTable';
  import {AudioRoot} from './AudioControls';
  import './style.css';
  import './online.css';
  import './tabletop/entry.css';
  import './p4-gods.css';
  import './tabletop/controls.css';
  document.getElementById('local-engine').remove();
  const packed=document.getElementById('local-art');
  const art=JSON.parse(packed.textContent);
  packed.remove();
  createRoot(document.getElementById('root')).render(<AudioRoot><LocalTable art={art}/></AudioRoot>);
 `,resolveDir:resolve('apps/client/src'),loader:'tsx'},
 loader:{'.jpg':'dataurl','.png':'dataurl','.svg':'dataurl','.webp':'dataurl'},
 define:{'process.env.NODE_ENV':'"production"'},
 plugins:[{name:'embedded-engine',setup(api){
  api.onResolve({filter:/^virtual:hotseat$/},()=>({path:'worker',namespace:'hotseat'}));
  api.onLoad({filter:/.*/,namespace:'hotseat'},()=>({loader:'js',contents:'export default document.getElementById("local-engine").textContent;'}));
 }}],
 jsx:'automatic',platform:'browser',target:'es2022',bundle:true,write:false,minify:true,outfile:'local.js',
});
const js=output.outputFiles.find(f=>f.path.endsWith('.js')).text;
const css=output.outputFiles.find(f=>f.path.endsWith('.css')).text;
const refs=JSON.parse(await readFile('dist/references/index.json','utf8')),art={};
if(Object.keys(refs).length!==153)throw Error('缺少原始牌面');
for(const [id,path] of Object.entries(refs)){
 if(!/^[\w-]+$/.test(id)||!['/references/'+id+'.jpg','/references/'+id+'.png'].includes(path))throw Error('牌面地址不匹配');
 const bytes=await readFile('dist'+path);
 art[id]='data:image/'+(path.endsWith('.jpg')?'jpeg':'png')+';base64,'+bytes.toString('base64');
}
const html=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#173e34"><title>应猴传说 · 同屏试玩</title><style>${css}</style></head><body><div id="root"></div><script type="text/plain" id="local-engine">${worker.replace(/<\/script/gi,'<\\/script')}</script><script type="application/json" id="local-art">${JSON.stringify(art)}</script><script>${js.replace(/<\/script/gi,'<\\/script')}</script></body></html>`;
await writeFile(file,html,{flag:'wx'});
console.log(JSON.stringify({file,bytes:Buffer.byteLength(html),faces:Object.keys(art).length,sha256:createHash('sha256').update(html).digest('hex')}));
