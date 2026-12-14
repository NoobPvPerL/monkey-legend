import {build} from 'esbuild';
await build({entryPoints:['staging/render/server.mjs','staging/render/client.mjs'],outdir:'staging/render/dist',bundle:true,packages:'external',platform:'node',target:'node22.12',format:'esm'});
