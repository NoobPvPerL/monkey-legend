import {once} from 'node:events';
import {timingSafeEqual} from 'node:crypto';
import {createServer,request} from 'node:http';
import pg from 'pg';
import {createGateway as baseline} from '../../apps/server/src/render-baseline.gateway.ts';
import {createGateway as candidate} from '../../apps/server/src/gateway.ts';
import {options,databaseOptions,confirmStage} from './config.mjs';
async function main(){
 const config=options(),{origin,mode,access,id,local}=config;
 const pool=new pg.Pool({...databaseOptions(process.env.STAGE_DATABASE_URL,'mlstage_runtime',local),max:10});
 pool.on('error',()=>console.error('Staging database idle connection closed'));
 const database=await confirmStage(pool,config);
 const q=Object.freeze({ml_health:'select public.ml_health() v',ml_maintenance:'select public.ml_maintenance(20) v',ml_room:'select public.ml_room($1::jsonb) v',ml_watch:'select public.ml_watch($1::jsonb) v',ml_chat:'select public.ml_chat($1::jsonb) v'});
 const rpc=async(name,args)=>{
   if(!Object.hasOwn(q,name))throw Error('Unknown stage RPC');
   return (await pool.query(q[name],name==='ml_health'||name==='ml_maintenance'?[]:[JSON.stringify(args.p_request)])).rows[0].v};
 const gateway=(mode==='clean'?baseline:candidate)({origin,rpc});
 gateway.http.listen(0,'127.0.0.1');await once(gateway.http,'listening');
 const upstream=gateway.http.address().port;
 const authorized=x=>typeof x==='string'&&/^[a-f0-9]{48}$/.test(x)&&timingSafeEqual(Buffer.from(x),Buffer.from(access));
 const sockets=new Set();
 function bridge(req,path){
  const headers={...req.headers};delete headers['x-stage-access'];
  const b=request({hostname:'127.0.0.1',port:upstream,path,method:req.method,headers,timeout:20000});b.on('timeout',()=>b.destroy());return b;
 }
 const front=createServer((req,res)=>{
  const health=(req.method==='GET'||req.method==='HEAD')&&req.url==='/render-health';
  if(!health&&!authorized(req.headers['x-stage-access'])){res.writeHead(403).end();return}
  res.setHeader('Cache-Control','no-store');
  if(req.url==='/stage-check'){
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify({app:'monkey-legend-stage',mode,database,id}));return}
  const b=bridge(req,health?'/ready':req.url);
  b.on('response',src=>{res.writeHead(src.statusCode??502,src.headers);src.pipe(res)});
  b.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end()});
  res.on('close',()=>{if(!res.writableEnded)b.destroy()});req.pipe(b);
 });
 front.on('upgrade',(req,socket,head)=>{
  if(!authorized(req.headers['x-stage-access'])){socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return}
  sockets.add(socket);socket.on('close',()=>sockets.delete(socket));
  const b=bridge(req,req.url);
  socket.on('error',()=>b.destroy());
  b.on('upgrade',(reply,peer,h)=>{
   const raw=reply.rawHeaders.reduce((s,v,i)=>s+v+(i%2?'\r\n':': '),'');
   socket.write('HTTP/1.1 '+reply.statusCode+' '+reply.statusMessage+'\r\n'+raw+'\r\n');
   if(h.length)socket.write(h);if(head.length)peer.write(head);
   peer.on('error',()=>socket.destroy());socket.on('close',()=>peer.destroy());peer.on('close',()=>socket.destroy());
   peer.pipe(socket);socket.pipe(peer);
  });
  b.on('response',()=>socket.destroy());b.on('error',()=>socket.destroy());b.end();
 });
 const port=Number(process.env.PORT??10000);
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT');
 front.listen(port,local?'127.0.0.1':'0.0.0.0',()=>console.log('Isolated Render gateway started:',mode));
 let stopping=false;
 function stop(){if(stopping)return;stopping=true;front.close();front.closeAllConnections();
  for(const s of sockets)s.destroy();void gateway.close().then(()=>pool.end()).finally(()=>process.exit(0));setTimeout(()=>process.exit(1),10000).unref()}
 process.once('SIGTERM',stop);process.once('SIGINT',stop);
}
main().catch(error=>{console.error('Stage startup refused:',error.code??'check stage environment, database connection and identity');process.exit(1)});
