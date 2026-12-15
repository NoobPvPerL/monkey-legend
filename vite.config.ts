import {defineConfig} from 'vite';
// @ts-expect-error Node-only build helper; no client imports.
import {offlineSource} from './tools/build-offline.mjs';

export default defineConfig({
 root:'apps/client',publicDir:'../../public',
 build:{outDir:'../../dist',emptyOutDir:true},
 server:{host:'127.0.0.1',fs:{allow:['.']}},preview:{host:'127.0.0.1'},
 plugins:[{
  name:'offline-desk',
  resolveId(id){if(id==='virtual:hotseat')return '\0virtual:hotseat';},
  async load(id){
   if(id==='\0virtual:hotseat')return 'export default '+JSON.stringify(await offlineSource());
  },
 }],
});
