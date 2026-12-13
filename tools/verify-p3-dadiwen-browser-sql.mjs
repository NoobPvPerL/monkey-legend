import {readFile,readdir,writeFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
const browser=JSON.parse(await readFile('artifacts/p3-dadiwen/browser-flows.json','utf8'));assert.equal(browser.errors.length,0);assert.equal(browser.flows.length,8);
const db=new PGlite();await db.waitReady;await db.exec('create role anon;create role authenticated;');
const report={scope:'Replay actual browser commands from arranged initial scenarios through isolated031 PostgreSQL; compare entire states, no production.',flows:[],passed:false};
try{for(const file of (await readdir('database/migrations')).filter(f=>/^\d{3}_/.test(f)&&Number(f.slice(0,3))<=31).sort())await db.exec(await readFile('database/migrations/'+file,'utf8'));
 for(const file of ['database/verify-p3-dadiwen.sql'])for(const result of await db.exec(await readFile(file,'utf8')))for(const row of result.rows)for(const [key,value] of Object.entries(row))if(key.endsWith('_ready'))assert.equal(value,true,key);
 for(const flow of browser.flows){let state=flow.initial;for(const entry of flow.intents){assert.equal(entry.ok,true);const sql=(await db.query('select ml_private.dispatch($1::jsonb,$2::jsonb,$3) v',[JSON.stringify(state),JSON.stringify(entry.command),entry.at])).rows[0].v;assert.equal(sql.ok,true,sql.error);assert.deepEqual(sql.state,entry.expected);state=sql.state;}assert.deepEqual(state,flow.state);report.flows.push({scenario:flow.scenario,view:flow.view,commands:flow.intents.length,passed:true});}report.passed=true;console.log(JSON.stringify(report));
}finally{await db.close();await writeFile('artifacts/p3-dadiwen/browser-sql-replay.json',JSON.stringify(report,null,2)+'\n');}
