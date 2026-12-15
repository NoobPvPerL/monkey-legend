import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
const common={bundle:true,packages:'external',platform:'node',target:'node22.12',format:'esm'};
if(process.argv.includes('--friends')){
 // Only the empty cluster is prebuilt. This skips the second WASM engine used
 // by initdb on low-memory hosts; game migrations still run at first startup.
 const {PGlite}=await import('@electric-sql/pglite');
 const db=await PGlite.create({postgresqlconf:'shared_buffers = 12MB\nmax_connections = 10\n'});
 try{
  const bytes=Buffer.from(await (await db.dumpDataDir('gzip')).arrayBuffer());
  const digest=createHash('sha256').update(bytes).digest('hex');
  await mkdir('server-dist',{recursive:true});
  await writeFile('server-dist/friends-empty.tar.gz',bytes);
  await build({...common,entryPoints:['apps/server/src/friends.ts'],outfile:'server-dist/friends.mjs',
   define:{__EMPTY_CLUSTER_SHA__:JSON.stringify(digest)}});
 }finally{await db.close();}
}else{
 await build({...common,entryPoints:['apps/server/src/index.ts'],outfile:'server-dist/index.mjs',sourcemap:true});
}
