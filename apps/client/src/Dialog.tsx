import {useEffect,useId,useRef} from 'react';
import type {ReactNode} from 'react';
import {createPortal} from 'react-dom';
import './tabletop/c-auxiliary.css';
const dialogs:HTMLElement[]=[];
let layer=40;

export default function Dialog({title,onClose,children,className=''}:{title:string;onClose:()=>void;children:ReactNode;className?:string}) {
 const panel=useRef<HTMLElement>(null),close=useRef(onClose),titleId=useId();close.current=onClose;
 useEffect(()=>{
  const previous=document.activeElement as HTMLElement|null,node=panel.current!;
  for(const dialog of dialogs){dialog.inert=true;dialog.setAttribute('aria-hidden','true');}
  dialogs.push(node);node.parentElement!.style.zIndex=String(++layer);
  const focusable=()=>[...node.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,[tabindex="0"]')].filter(x=>x.getClientRects().length);
  (focusable()[0]??node).focus();
  const key=(event:KeyboardEvent)=>{
   if(dialogs.at(-1)!==node||event.isComposing||event.defaultPrevented)return;
   if(event.key==='Escape'){event.preventDefault();close.current();}
   if(event.key==='Tab'){
    const items=focusable(),first=items[0],last=items.at(-1);
    if(!first){event.preventDefault();node.focus();}
    else if(event.shiftKey&&(document.activeElement===first||document.activeElement===node)){event.preventDefault();last!.focus();}
    else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===node)){event.preventDefault();first.focus();}
   }
  };
  const containFocus=(e:FocusEvent)=>{
   if(dialogs.at(-1)===node&&e.target instanceof Node&&!node.contains(e.target))(focusable()[0]??node).focus();
  };
  document.addEventListener('focusin',containFocus);
  node.addEventListener('keydown',key);
  return()=>{document.removeEventListener('focusin',containFocus);node.removeEventListener('keydown',key);const index=dialogs.indexOf(node);if(index>=0)dialogs.splice(index,1);const top=dialogs.at(-1);if(top){top.inert=false;top.removeAttribute('aria-hidden');if(previous?.isConnected&&top.contains(previous))previous.focus();else top.querySelector<HTMLElement>('button,input,a[href]')?.focus();}else if(previous?.isConnected)previous.focus();};
 },[]);
 return createPortal(
  <div className="online-dialog-backdrop c-dialog-backdrop" onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
   <section ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} className={`online-dialog c-dialog ${className}`}>
    <header>
     <h2 id={titleId}>{title}</h2>
     <button type="button" className="ml-utility" data-sfx="back" onClick={onClose} aria-label={`关闭${title}`}>关闭 ×</button>
    </header>
    <div className="online-dialog-body" tabIndex={0} role="region" aria-labelledby={titleId}>{children}</div>
   </section>
  </div>,document.body
 );
}
