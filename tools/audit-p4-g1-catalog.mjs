// Run at the repo root: node tools/audit-p4-g1-catalog.mjs > report.json
// Historical v25 only. No skill, pricing, faction-counting or selection rules.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';

const version = 'web-v0.1.25';
const godDoc = 'docs/cards/神牌.md', basicDoc = 'docs/cards/基础牌.md';
const manifest = JSON.parse(await readFile('docs/assets-manifest.json', 'utf8'));
const assets = manifest.assets ?? manifest.images;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
function only(matches, label) {
  assert.equal(matches.length, 1, 'Expected exactly one ' + label);
  return matches[0];
}
async function source(path) {
  const entry = only(manifest.sourceDocuments.filter(x => x.path === path), path);
  const text = (await readFile(path, 'utf8')).replaceAll('\r\n', '\n');
  // The inventory hashed the Windows originals. Do not change Git line endings.
  assert.equal(sha(text.replaceAll('\n', '\r\n')), entry.sha256, 'Source mismatch: ' + path);
  return text;
}
const godsText = await source(godDoc), basicText = await source(basicDoc);
function section(text, id) {
  const block = only(text.split(/^<a id="/m).filter(s => s.startsWith(id+'"></a>')), id);
  const pairs = Array.from(block.matchAll(/^\| ([^|]+) \| ([^|]+) \|$/gm),
    ([, field, value]) => [field.trim(), value.trim()]);
  const fields = Object.fromEntries(pairs);
  assert.equal(fields.ID, '`'+id+'`', 'Wrong ID for '+id);
  return {fields, block};
}

// Bundle in memory so the audit uses actual versioned runtime data, not source regexes.
const {build} = createRequire(resolve('package.json'))('esbuild');
const result = await build({entryPoints:['packages/game-data/src/index.ts'], write:false,
  bundle:true, platform:'node', format:'esm'});
const api = await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64'));
assert.equal(api.P4_G0_RULE_VERSION, version);
const runtime = api.runtimeForVersion(version), catalog = api.godCatalogForVersion(version);
const sourceCatalog = api.sourceCatalogForVersion(version);
const ids = Object.keys(runtime.cards).sort();
assert.equal(Object.keys(catalog).length, 16);
assert.ok(Object.values(catalog).every(row => row.enabled === false), 'Active reference under G0');
assert.deepEqual(api.enabledGodIdsForVersion(version), []);
assert.equal(runtime.characterIds.length, 53);
assert.equal(new Set(runtime.characterIds).size, 53);
assert.ok(runtime.characterIds.every(id => /^character-\d{3}$/.test(id)));
assert.deepEqual(Object.keys(runtime.characters).sort(), [...runtime.characterIds].sort());
assert.equal(api.courseIdsForVersion(version).length, 8);
assert.equal(ids.length, 76);
assert.deepEqual(Object.keys(sourceCatalog.cards).sort(), ids);
assert.equal(runtime.allCards.length, 191);
assert.equal(new Set(runtime.allCards).size, 191);
assert.deepEqual(runtime.allCards, api.runtimeForVersion('web-v0.1.24').allCards);
assert.deepEqual([...runtime.allCards].sort(), ids.flatMap(id => {
  assert.match(id, /^basic-\d{3}$/);
  return Array.from({length:runtime.cards[id].copies}, (_,i) => id+'#'+String(i+1).padStart(2,'0'));
}).sort());

const refs = [
  ['god-003', 'May', 'asset-0098', null],
  ['god-006', '草帝汶', 'asset-0113', '帝汶'],
  ['god-009', '猴二', 'asset-0109', '外星'],
  ['god-010', '乔纳森', 'asset-0103', '搏击操'],
];
const faces = [];
for (const [id,name,assetId,printedMention] of refs) {
  const {fields,block} = section(godsText,id);
  const row = catalog[id], facePath = 'assets/cards/神牌/'+name+'.png';
  assert.deepEqual([row.id,row.name,row.hp,row.maxHp,row.faction,row.enabled], [id,name,4,4,'中立',false]);
  assert.deepEqual([fields.名称,fields.类别,fields.子类,fields.牌面血量,fields.阵营,fields.出生地],
    [name,'神牌','角色','4','未注明','未注明']);
  assert.equal(fields.来源图片, '['+name+'.png](<../../'+facePath+'>)');
  const links = assets.flatMap(asset => asset.contentRefs.filter(r => r.cardId === id).map(ref => ({asset,ref})));
  const {asset,ref} = only(links.filter(x => x.ref.usage === 'card_face'),id+' card face');
  assert.deepEqual([asset.id,asset.path,asset.category,asset.usage,ref.name,ref.document,ref.anchor],
    [assetId,facePath,'神牌','card_face',name,godDoc,id]);
  assert.ok(asset.workspaceOriginalPaths.includes(fields['原始文件（工作区）'].replaceAll('`','')));
  const bytes = await readFile(facePath);
  assert.equal(bytes.length,asset.bytes,facePath);
  assert.equal(sha(bytes),asset.sha256,facePath);
  assert.equal(bytes.subarray(0,16).toString('hex'),'89504e470d0a1a0a0000000d49484452',facePath);
  const dimensions = [bytes.readUInt32BE(16),bytes.readUInt32BE(20)];
  assert.deepEqual(dimensions,[720,1280]);
  const printed = block.split('### 能力文本（牌面）')[1].split('### 用户补充')[0];
  if (printedMention) assert.ok(printed.includes(printedMention),id);
  const skills = Array.from(printed.matchAll(/^- ([^：\n]+)：/gm), m => m[1].trim());
  assert.equal(skills.length,id==='god-003'?2:3,id);
  faces.push({id,name,source:godDoc+'#'+id,printedHP:row.hp,printedFaction:fields.阵营,
    printedSpawn:fields.出生地,v25Faction:row.faction,enabled:row.enabled,skills,printedMention,
    assetId,facePath,dimensions,faceSha256:asset.sha256,
    otherAssets:links.filter(x=>x.ref.usage!=='card_face').map(x=>x.asset.path)});
}

// Source occurrences only. A tag is NOT a ruling on actual play, virtual cards or recovery.
const buckets = Object.fromEntries(refs.filter(x=>x[3]).map(x=>[x[3],[]]));
for (const id of ids) {
  const card = sourceCatalog.cards[id], {fields} = section(basicText,id);
  assert.deepEqual(card.tags,[fields.牌面词条],id+' source tag');
  assert.deepEqual(runtime.cardTags[id],card.tags,id+' runtime tag');
  assert.equal(card.source, basicDoc+'#'+id);
  assert.equal(card.name,fields.名称);
  assert.equal(card.subtype,fields.子类);
  for (const tag of card.tags) if (Object.hasOwn(buckets,tag)) {
    const face = only(assets.filter(a=>a.contentRefs.some(r=>r.cardId===id&&r.usage==='card_face')),id);
    buckets[tag].push({id,name:card.name,subtype:card.subtype,copies:runtime.cards[id].copies,
      source:card.source,assetId:face.id,facePath:face.path});
  }
}
const tagInventory = Object.entries(buckets).map(([tag,cards])=>({
  tag,definitions:cards.length,instances:cards.reduce((s,x)=>s+x.copies,0),cards
}));
assert.deepEqual(tagInventory.map(t=>[t.tag,t.definitions,t.instances]),[['帝汶',9,26],['外星',17,46],['搏击操',7,22]]);
console.log(JSON.stringify({scope:'Offline reference audit only; not authorization to activate G1',
  version,ordinary:runtime.characterIds.length,courses:api.courseIdsForVersion(version).length,
  basicDefinitions:ids.length,basicInstances:runtime.allCards.length,
  godReferences:Object.keys(catalog).length,godEnabled:api.enabledGodIdsForVersion(version).length,
  faces,tagInventory},null,2));
