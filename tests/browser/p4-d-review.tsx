import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import DraftBoard from '../../apps/client/src/DraftBoard';
import OnlineBoard from '../../apps/client/src/OnlineBoard';
import SpectatorBoard from '../../apps/client/src/SpectatorBoard';
import type {RoomSnapshot} from '../../packages/online/src/protocol';
import '../../apps/client/src/style.css';
import '../../apps/client/src/online.css';

type Reply={id:string;snapshot:RoomSnapshot;left?:boolean};
function App(){
  const [data,setData]=useState<Reply>(),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function call(body:object){
    setBusy(true);
    try{
      const r=await fetch('/rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      const reply=await r.json();
      if(!r.ok)throw Error(reply.error);
      history.replaceState(reply.left?null:{review:reply.id},'');
      setData(reply);
    }catch(err){setError(String(err));}
    finally{setBusy(false);}
  }
  useEffect(()=>{
    const params=new URLSearchParams(location.search),id=history.state?.review;
    void call(id?{op:'resume',id}:{op:'open',scene:params.get('scene')??'draft',viewer:params.get('viewer')??'actor'});
  },[]);
  if(error)return <p role="alert">{error}</p>;
  if(!data)return <p>加载本地隔离场景…</p>;
  if(data.left)return <p role="status">已退出观战</p>;
  const snapshot=data.snapshot;
  const send=(intent:unknown)=>{void call({op:'send',id:data.id,intent});};
  const props={busy,animations:false,onToggleAnimations:()=>{}};
  return <main className="online-app" aria-busy={busy}>
    <header className="topbar"><div className="wordmark">应猴传说 <span>P4 D · 本机隔离审核</span></div></header>
    {snapshot.draft?<DraftBoard draft={snapshot.draft} seat={snapshot.seat} members={snapshot.members}
      serverTime={snapshot.serverTime} busy={busy} send={send}/>:
      snapshot.role==='spectator'?<SpectatorBoard {...props} snapshot={snapshot} onLeave={()=>void call({op:'leave',id:data.id})}/>:
      <OnlineBoard {...props} snapshot={snapshot} onRematch={()=>{}} send={send}/>}
  </main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
