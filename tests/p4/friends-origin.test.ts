import type {IncomingMessage} from 'node:http';
import {expect,it} from 'vitest';
import {friendsConfig} from '../../apps/server/src/friends-config';

const host='room-12.app.workbuddy.host',origin='https://'+host;
const request=(authority:string,source:string|undefined,upgrade=true,method='GET')=>({
 method,headers:{host:authority,origin:source,upgrade:upgrade?'websocket':undefined,
 'sec-fetch-site':'same-origin','x-forwarded-host':host}
} as unknown as IncomingMessage);

it('uses exact HTTPS WorkBuddy origin and does not infer trusted proxies',async()=>{
 const {requestAllowed:allow,host:binding}=await friendsConfig({PORT:'3010'});
 expect(binding).toBe('0.0.0.0');
 expect(allow(request(host,origin))).toBe(true);
 expect(allow(request(host,undefined,false))).toBe(true);
 expect(allow(request(host,undefined,false,'POST'))).toBe(false);
 for(const src of [undefined,'null','https://other.app.workbuddy.host','http://'+host,origin+'/','https://invalid.example']){
  expect(allow(request(host,src))).toBe(false);
 }
 expect(allow(request('proxy',origin))).toBe(false);
 expect(allow(request('127.0.0.1:3010','http://127.0.0.1:3010'))).toBe(false);
});
it('allows a pinned HTTPS origin when Host is rewritten; rejects noncanonical inputs',async()=>{
 const {requestAllowed:allow}=await friendsConfig({PORT:'3010',ML_WEB_ORIGIN:origin});
 expect(allow(request('proxy',origin))).toBe(true);
 expect(allow(request('proxy','https://different.app.workbuddy.host'))).toBe(false);
 for(const pinned of ['','*','http://'+host,origin+'/','https://*.app.workbuddy.host',origin+'?sharecode=x',origin+'.example'])
  await expect(friendsConfig({ML_WEB_ORIGIN:pinned})).rejects.toThrow();
});
it('limits local browser tests to the local listening port',async()=>{
 const {requestAllowed:allow,host:binding}=await friendsConfig({ML_LOOPBACK:'1',PORT:'3010'});
 expect(binding).toBe('127.0.0.1');
 expect(allow(request('127.0.0.1:3010','http://127.0.0.1:3010'))).toBe(true);
 expect(allow(request('127.0.0.1:3011','http://127.0.0.1:3011'))).toBe(false);
});
