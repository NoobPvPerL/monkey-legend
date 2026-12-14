import {readFile,mkdir,copyFile,writeFile} from 'node:fs/promises';
import {extname,join} from 'node:path';
import {build} from 'esbuild';

const manifest=JSON.parse(await readFile('docs/assets-manifest.json','utf8'));
const bundled=await build({stdin:{contents:"export * from './packages/game-data/src/index.ts';export {CURRENT_RULE_VERSION} from './packages/online/src/version.ts';",resolveDir:process.cwd()},
 bundle:true,write:false,platform:'node',format:'esm'});
const data=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].contents).toString('base64'));
const version=data.CURRENT_RULE_VERSION,active=data.ACTIVE_RULE_VERSIONS.indexOf(version);
if(active<0)throw Error('素材规则版本未列入可用规则：'+version);
const runtime=data.runtimeForVersion(version);
// Saved games can still use earlier course sets. Keep their stable reference IDs.
const faces=new Map();
for(const v of data.ACTIVE_RULE_VERSIONS.slice(0,active+1))for(const id of data.courseIdsForVersion(v)){
 const source=data.coursesForVersion(v)[id].source;
 if(extname(source)!=='.jpg')throw Error('课程牌面应与网页固定的 .jpg 路径一致：'+id);
 faces.set(id,source);
}
const whitelist=new Set([...Object.keys(runtime.cards),...runtime.characterIds,...faces.keys()]);
const map={};await mkdir('public/references',{recursive:true});
for(const image of manifest.images??manifest.assets??[])for(const ref of image.contentRefs??[]){
 if(!whitelist.has(ref.cardId)||map[ref.cardId])continue;
 // The rules panel requests the original card face, not the companion illustration.
 if(faces.has(ref.cardId)&&(faces.get(ref.cardId)!==image.path||ref.usage!=='card_face'))continue;
 const file=ref.cardId+extname(image.path);
 await copyFile(image.path,join('public/references',file));map[ref.cardId]=`/references/${file}`;
}
const missing=[...whitelist].filter(id=>!map[id]);
if(missing.length)throw Error('素材映射缺失：'+missing.join(', '));
await writeFile('public/references/index.json',JSON.stringify(map,null,2)+'\n');
console.log(`已根据稳定ID准备${whitelist.size}份浏览器参考素材，原图未修改。`);
