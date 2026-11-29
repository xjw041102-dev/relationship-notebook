import {shared} from './connection.js';
import {validate} from './core.js';

export const demo=location.pathname==='/demo/';
const key=demo?'relationship-notebook-demo-v1':'relationship-notebook-v1';
export const preferenceKey=name=>key+'-'+name;
export const cloud=shared && !demo;
const db=cloud?null:await new Promise((resolve,reject)=>{
  const req=indexedDB.open(key,1);
  req.onupgradeneeded=()=>req.result.createObjectStore('notebook');
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
});
const channel=new BroadcastChannel(key);
export function onChange(handler){channel.onmessage=handler;}
async function cloudRequest(method,book){
  const response=await fetch('/api/book',{method,cache:'no-store',credentials:'same-origin',headers:book?{'Content-Type':'application/json'}:{},body:book?JSON.stringify(book):undefined});
  if(!response.ok)throw Error(response.status===409?'其他设备已修改资料，请刷新后重试。':response.status===413?'共享资料超过大小限制。':'共享存储不可用，请检查登录与网络。');
  return response.json();
}
async function sharedTransaction(change){
  const current=await cloudRequest('GET');
  if(!change)return current;
  const next=change(current);
  if(next===current)return current;
  const ack=await cloudRequest('PUT',{base:current.revision,rows:next.rows});
  channel.postMessage('changed');
  return {rows:next.rows,revision:ack.revision};
}
export function transaction(change){
  if(cloud)return sharedTransaction(change);
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('notebook',change?'readwrite':'readonly');
    const store=tx.objectStore('notebook');
    const req=store.get('book');
    let result,error;
    req.onsuccess=()=>{
      try{
        const before=req.result || {rows:[],revision:null};
        result=change?change(before):before;
        if(change && result!==before){result.revision=crypto.randomUUID();store.put(result,'book');}
      }catch(e){error=e;tx.abort();}
    };
    tx.onabort=()=>reject(error||tx.error||Error('本机存储失败'));
    tx.oncomplete=()=>{if(change)channel.postMessage('changed');resolve(result);};
  });
}
export function applyChanges(rows,changes,expected){
  const keyOf=r=>r.kind+':'+r.id;
  const current=new Map(rows.map(r=>[keyOf(r),r]));
  const prior=new Map(expected.map(r=>[keyOf(r),r.version]));
  for(const change of changes){
    const id=keyOf(change);
    if(current.get(id)?.version!==prior.get(id))throw Error('其他窗口已修改这条记录，请刷新后再试。');
    if(!change.deleted)validate(change.kind,change.value);
    current.set(id,{...change,deleted:!!change.deleted,version:crypto.randomUUID()});
  }
  return [...current.values()];
}
export function readBackup(payload){
  if(payload?.format!=='relationship-notebook' || payload.version!==1 || !Array.isArray(payload.rows))throw Error('请选择联系簿导出的版本 1 JSON 备份');
  const ids=new Set();
  return payload.rows.map(r=>{
    if(!r || !['contact','settings','event','suggestion','interaction','favor','disposition'].includes(r.kind) || typeof r.id!=='string' || !/^[\w:-]{1,200}$/.test(r.id) || typeof r.deleted!=='boolean')throw Error('备份记录格式错误');
    const id=r.kind+':'+r.id;
    if(ids.has(id))throw Error('备份包含重复记录');
    ids.add(id);
    if(!r.deleted || r.value!=null)validate(r.kind,r.value);
    return {id:r.id,kind:r.kind,value:r.value,deleted:r.deleted,version:crypto.randomUUID()};
  });
}
