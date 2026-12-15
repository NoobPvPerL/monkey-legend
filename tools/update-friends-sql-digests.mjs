import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
const root=new URL('../',import.meta.url);
const read=p=>readFileSync(new URL(p,root));
const paths=[
 ...readdirSync(new URL('database/migrations/',root)).filter(s=>s.endsWith('.sql')).sort().map(s=>'database/migrations/'+s),
 'database/performance/v40/041_p4_performance.sql',
 'database/performance/v40/042_friends_small_ffa.sql',
 'database/performance/v40/verify-friends-small-ffa.sql',
 'database/performance/v40/verify.sql',
 'database/verify-p4-g4.sql'
];
const file='apps/server/src/friends-sql.json';
const output=JSON.stringify(Object.fromEntries(paths.map(p=>[p,createHash('sha256').update(read(p)).digest('hex')])),null,2)+'\n';
if(process.argv.includes('--check')){
 if(read(file).toString()!==output)throw Error('Friends SQL digest manifest is stale');
}else writeFileSync(new URL(file,root),output);
