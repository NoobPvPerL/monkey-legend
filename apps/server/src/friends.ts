import {once} from 'node:events';
import {createGateway} from './gateway';
import {friendsConfig} from './friends-config';
import {openFriends} from './friends-db';
declare const __EMPTY_CLUSTER_SHA__:string;

async function serve(){
 const config=await friendsConfig(process.env);
 let running:Awaited<ReturnType<typeof openFriends>>|undefined;
 let stopping=false;
 const gateway=createGateway({friendsSmallFfa:true,...config,available:()=>!!running&&!stopping,rpc:async(name,args)=>{
  if(!running)throw Error('服务启动中');
  return running.rpc(name,args);
 }});
 const stop=new Promise<void>(done=>{
  const requestStop=()=>{
   if(stopping)return;
   stopping=true;done();
  };
  process.on('SIGTERM',requestStop);
  process.on('SIGINT',requestStop);
 });
 try{
  gateway.http.listen(config.port,config.host);
  await once(gateway.http,'listening');
  console.log('应猴传说好友服：正在核验游戏，等待 /ready 返回 200');
  running=await openFriends(process.env.ML_FRIENDS_DATA??'data/p4-friends-234',__EMPTY_CLUSTER_SHA__);
  if(!stopping)console.log('应猴传说好友服：'+(running.first?'首次安装':'原目录重启')+'，040 + 041、G4 和 2–4 人好友房已核验');
  await stop;
 }finally{
  stopping=true;
  try{await gateway.close();}finally{await running?.close();}
 }
}
serve().catch(e=>{
 console.error(e instanceof Error?e.message:'启动或关闭失败，请检查数据目录');
 process.exitCode=1;
});
