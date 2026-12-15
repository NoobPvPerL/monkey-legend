import {readFile} from 'node:fs/promises';
import type {IncomingMessage} from 'node:http';

const workbuddy=/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.app\.workbuddy\.host$/;
export async function friendsConfig(env:NodeJS.ProcessEnv){
 const port=Number(env.PORT??5284);
 const loopback=env.ML_LOOPBACK??(env.PORT===undefined?'1':'0');
 if(!Number.isInteger(port)||port<1||port>65535||!['0','1'].includes(loopback))throw Error('PORT 或 ML_LOOPBACK 无效');
 let fixed:unknown=env.ML_WEB_ORIGIN;
 if(fixed===undefined){
  try{
   fixed=JSON.parse(await readFile('config/friends.json','utf8')).origin;
   if(!fixed)throw Error('缺少站点 origin');
  }catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw Error('config/friends.json 无效');}
 }
 if(fixed!==undefined&&(typeof fixed!=='string'||!fixed.startsWith('https://')||!workbuddy.test(fixed.slice(8))))
  throw Error('请填写完整的 WorkBuddy HTTPS 来源，不含路径、斜杠或分享码');
 const pinned=typeof fixed==='string'?fixed:undefined;
 function requestAllowed(req:IncomingMessage){
  const {origin,upgrade,host}=req.headers;
  if(!host)return false;
  // Never infer a public host from X-Forwarded-* or use a suffix check on Origin.
  const allowed=pinned??(workbuddy.test(host)?'https://'+host:
   loopback==='1'&&['127.0.0.1:'+port,'localhost:'+port].includes(host)?'http://'+host:undefined);
  if(!allowed)return false;
  return origin===allowed||(origin===undefined&&!upgrade&&req.method==='GET'&&req.headers['sec-fetch-site']==='same-origin');
 }
 return {port,host:loopback==='1'?'127.0.0.1':'0.0.0.0',requestAllowed,origin:pinned??''};
}
