// Only the lazy offline desk imports this module. Never read a running server's data directory.
import {build} from 'esbuild';
import {gzipSync} from 'node:zlib';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname,join,basename} from 'node:path';
import {createRequire} from 'node:module';
const pack=bytes=>gzipSync(bytes,{level:5}).toString('base64');
export async function offlineSource(){
 const hashes=JSON.parse(await readFile('apps/server/src/friends-sql.json','utf8'));
 const paths=Object.keys(hashes).filter(p=>p.startsWith('database/migrations/')).sort();
 if(paths.length!==41||!paths.every((path,i)=>basename(path).startsWith(String(i).padStart(3,'0')+'_')))throw Error('迁移清单不完整');
 const scripts=await Promise.all([...paths,'database/performance/v40/041_p4_performance.sql',
  'database/performance/v40/042_friends_small_ffa.sql','database/performance/v40/verify.sql',
  'database/performance/v40/verify-friends-small-ffa.sql','database/verify-p4-g4.sql'].map(async path=>{
   const bytes=await readFile(path);
   if(createHash('sha256').update(bytes).digest('hex')!==hashes[path])throw Error('SQL 校验失败：'+path);
   return pack(bytes);
 }));
 const lib=dirname(createRequire(import.meta.url).resolve('@electric-sql/pglite'));
 const binaries=await Promise.all(['pglite.wasm','initdb.wasm','pglite.data'].map(async name=>pack(await readFile(join(lib,name)))));
 const output=await build({entryPoints:['apps/client/src/local-worker.ts'],platform:'browser',format:'esm',target:'es2022',
  bundle:true,minify:true,write:false,external:['node:*'],
  // PGlite resolves a base URL even with all modules supplied. A blob: worker has no relative URLs.
  define:{'import.meta.url':'"file:///local-engine.js"'},
 });
 return 'const ML_BIN='+JSON.stringify(binaries)+',ML_SQL='+JSON.stringify(scripts)+';'+output.outputFiles[0].text;
}
