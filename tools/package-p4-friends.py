"""Make the independent WorkBuddy 'friends' ZIP. Run npm ci && npm run build:friends first."""
import argparse, hashlib, json, re, zipfile
from pathlib import Path

repo=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('target', type=Path)
p.add_argument('--base', required=True)
a=p.parse_args()
if not re.fullmatch('[0-9a-f]{40}',a.base):
    raise SystemExit('Expected full base commit')
out={}
def put(name,b):
    assert name not in out and b and '\\' not in name and '..' not in name
    out[name]=b if isinstance(b,bytes) else b.encode()
def add(path):
    q=repo/path
    assert q.is_file() and not q.is_symlink() and q.resolve().is_relative_to(repo)
    put(path,q.read_bytes())
def tree(directory,exts):
    for f in sorted((repo/directory).rglob('*')):
        if f.is_dir():continue
        path=f.relative_to(repo).as_posix()
        assert not any(s.startswith('.') for s in Path(path).parts),path
        assert f.suffix in exts,path
        add(path)

for f in ('tsconfig.json','vite.config.ts','package-lock.json','tools/build-server.mjs','tools/build-offline.mjs','tools/package-offline.mjs','server-dist/friends.mjs','server-dist/friends-empty.tar.gz','database/verify-p4-g4.sql','database/performance/v40/041_p4_performance.sql','database/performance/v40/verify.sql','database/performance/v40/042_friends_small_ffa.sql','database/performance/v40/verify-friends-small-ffa.sql'):
    add(f)
for d in ['apps','packages']:
    tree(d,{'.tsx','.ts','.css','.html','.json','.png','.svg','.webp','.jpg'})
tree('database/migrations',{'.sql'})
assert [int(Path(f).name[:3]) for f in sorted(out) if f.startswith('database/migrations/')]==list(range(41))
tree('dist',{'.html','.png','.jpg','.css','.json','.js','.svg','.webp','.jpeg','.ico'})
refs=json.loads(out['dist/references/index.json'])
assert len(refs)==153 and all('dist'+x in out for x in refs.values())
assert {s for s in out if s.startswith('dist/references/')}=={'dist'+x for x in refs.values()}|{'dist/references/index.json'}
pkg=json.loads((repo/'package.json').read_bytes())
lock=json.loads(out['package-lock.json'])
assert '@electric-sql/pglite' in pkg['dependencies'] and pkg['dependencies']==lock['packages']['']['dependencies']
assert hashlib.sha256(out['server-dist/friends-empty.tar.gz']).hexdigest().encode() in out['server-dist/friends.mjs']
sql=json.loads(out['apps/server/src/friends-sql.json'])
assert set(sql)=={s for s in out if s.startswith('database/')}
assert all(hashlib.sha256(out[name]).hexdigest()==digest for name,digest in sql.items())
# The independent distribution has no managed database adapter or SDK.
for path in ('apps/server/src/index.ts','apps/server/src/cloud.ts'):
    del out[path]
sdk='@tencent-ai/workbuddy-cloud-sdk'
del pkg['dependencies'][sdk]
del lock['packages']['']['dependencies'][sdk]
assert not lock['packages'].pop('node_modules/'+sdk).get('dependencies')
out['package-lock.json']=(json.dumps(lock,ensure_ascii=False,indent=2)+'\n').encode()
pkg['description']='应猴传说 P4 · 好友版，内置 PGlite，支持 2～4 人各自为战'
pkg['scripts']={'prebuild':'node tools/restore-friends-assets.mjs','typecheck':pkg['scripts']['typecheck'],'build':pkg['scripts']['build']+' --friends','start':'node server-dist/friends.mjs'}
put('package.json',json.dumps(pkg,ensure_ascii=False,indent=2)+'\n')
put('README.md',(repo/'docs/p4-friends-workbuddy.md').read_bytes())
put('tools/restore-friends-assets.mjs',"""// The prebuilt ZIP carries one copy of the runtime card faces.
// Restore Vite's publicDir before the first source rebuild.
import {cp,readFile,access} from 'node:fs/promises';
import {existsSync} from 'node:fs';
if(!existsSync('public/references/index.json')) await cp('dist/references','public/references',{recursive:true});
const refs=JSON.parse(await readFile('public/references/index.json','utf8'));
if(Object.keys(refs).length!==153) throw Error('牌面数量不符，请从原 ZIP 重新解压。');
for(const file of Object.values(refs)) await access('public'+file);
""")
put('FRIENDS.json',json.dumps(dict(variant='friends-pglite',sourceBase=a.base,appVersion=pkg['version'],engineRevision=40,overlay='041',friendsExtension='042',uiEdition='streamlined-hotseat',playerCounts={'ffa':[2,3,4],'team':[4],'gods':[4]},ruleVersions=['web-v0.1.25','web-v0.1.29'],noManagedCloudDatabase=True,requiredProcesses=1),indent=2)+'\n')
sha=lambda data:hashlib.sha256(data).hexdigest()
put('SHA256SUMS.txt',''.join(f'{sha(out[name])}  {name}\n' for name in sorted(out)))
with zipfile.ZipFile(a.target,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=8) as z:
    for name,data in sorted(out.items()):
        info=zipfile.ZipInfo(name,date_time=(2026,12,15,0,0,0))
        info.external_attr=0o100644<<16
        z.writestr(info,data,compress_type=zipfile.ZIP_DEFLATED,compresslevel=8)
with zipfile.ZipFile(a.target) as z:
    assert z.testzip() is None and len(z.namelist())==len(out)
    assert all(sha(z.read(n))==sha(v) for n,v in out.items())
print(json.dumps(dict(archive=a.target.name,bytes=a.target.stat().st_size,sha256=sha(a.target.read_bytes()),manifest=len(out)-1,mainJS=[name for name in out if re.match('dist/assets/index-.+\\.js$',name)],gatewaySHA256=sha(out['server-dist/friends.mjs']),performanceSHA256=sha(out['database/performance/v40/041_p4_performance.sql']),friendsExtensionSHA256=sha(out['database/performance/v40/042_friends_small_ffa.sql'])),indent=2))
