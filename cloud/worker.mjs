import {reminders,prepareFavor} from './assistant.mjs';
import {DurableObject} from 'cloudflare:workers';
import {validate} from '../src/core.mjs';
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const maxBytes=8*1024*1024;

export class Notebook extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);
    this.sql=ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS book (kind TEXT, id TEXT, row TEXT NOT NULL, PRIMARY KEY(kind,id))');
    this.sql.exec('CREATE TABLE IF NOT EXISTS head (id INTEGER PRIMARY KEY, revision TEXT)');
  }
  head(){return this.sql.exec('SELECT revision FROM head WHERE id=1').toArray()[0]?.revision??null;}
  rows(){return [...this.sql.exec('SELECT row FROM book ORDER BY rowid')].map(r=>JSON.parse(r.row));}
  async fetch(req){
    const path=new URL(req.url).pathname;
    if(path==='/assistant/reminders' && req.method==='GET')return json(reminders(this.rows()));
    if(path==='/assistant/favors' && req.method==='POST'){
      const raw=await req.text();if(raw.length>4000)return json({error:'size'},413);
      try{
        const input=JSON.parse(raw);
        return this.ctx.storage.transactionSync(()=>{
          const {row,result}=prepareFavor(this.rows(),input);
          if(row){
            this.sql.exec('INSERT INTO book VALUES(?,?,?)',row.kind,row.id,JSON.stringify(row));
            this.sql.exec('INSERT OR REPLACE INTO head VALUES(1,?)',crypto.randomUUID());
          }
          return json(result);
        });
      }catch{return json({error:'invalid favor'},400);}
    }
    if(path!=='/api/book')return json({error:'method'},405);
    if(req.method==='GET')return json({revision:this.head(),rows:this.rows()});
    if(req.method!=='PUT')return json({error:'method'},405);
    try{
      const reader=req.body?.getReader();if(!reader)return json({error:'body'},400);
      const decoder=new TextDecoder();let raw='',size=0;
      while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>maxBytes){await reader.cancel();return json({error:'size'},413);}raw+=decoder.decode(value,{stream:true});}
      const {base,rows}=JSON.parse(raw+decoder.decode());
      if(!Array.isArray(rows))return json({error:'rows'},400);
      const seen=new Set();
      for(const r of rows){
        if(!['contact','settings','interaction','event','suggestion','favor','disposition'].includes(r.kind)||typeof r.id!=='string'||!/^[\w:-]{1,200}$/.test(r.id)||typeof r.version!=='string'||!/^[-\w]{1,100}$/.test(r.version)||typeof r.deleted!=='boolean')return json({error:'record'},400);
        const k=r.kind+':'+r.id;if(seen.has(k))return json({error:'duplicate'},400);seen.add(k);
        if(!r.deleted||r.value!=null)validate(r.kind,r.value);
      }
      return this.ctx.storage.transactionSync(()=>{
        if(base!==this.head())return json({error:'stale'},409);
        const revision=crypto.randomUUID();
        this.sql.exec('DELETE FROM book');
        for(const r of rows)this.sql.exec('INSERT INTO book VALUES(?,?,?)',r.kind,r.id,JSON.stringify(r));
        this.sql.exec('INSERT OR REPLACE INTO head VALUES(1,?)',revision);
        return json({revision});
      });
    }catch{return json({error:'invalid or unsaved'},400);}
  }
}

export default {async fetch(req,env){
  if(!env.NOTEBOOK_PASSWORD || env.NOTEBOOK_PASSWORD.length<20)return json({error:'请先配置 NOTEBOOK_PASSWORD（至少 20 个字符）'},503);
  const enc=new TextEncoder();
  const digest=text=>crypto.subtle.digest('SHA-256',enc.encode(text));
  const url=new URL(req.url);
  if(url.pathname.startsWith('/assistant/')){
    if(!env.ASSISTANT_TOKEN || env.ASSISTANT_TOKEN.length<32)return json({error:'disabled'},404);
    if(!crypto.subtle.timingSafeEqual(await digest(req.headers.get('Authorization')||''),await digest('Bearer '+env.ASSISTANT_TOKEN)))return json({error:'unauthorized'},401);
    return env.NOTEBOOK.getByName('owner').fetch(req);
  }
  const expected='Basic '+btoa('owner:'+env.NOTEBOOK_PASSWORD);
  if(!crypto.subtle.timingSafeEqual(await digest(req.headers.get('Authorization')||''),await digest(expected))){
    return new Response('请登录自己的联系簿',{status:401,headers:{'WWW-Authenticate':'Basic realm="Notebook"','Cache-Control':'no-store'}});
  }
  if(url.pathname==='/api/book'){
    if(req.method==='PUT'&&(req.headers.get('Origin')!==url.origin||!req.headers.get('Content-Type')?.startsWith('application/json')))return json({error:'origin'},403);
    return env.NOTEBOOK.getByName('owner').fetch(req);
  }
  if(!['GET','HEAD'].includes(req.method))return json({error:'method'},405);
  if(url.pathname==='/connection.js')return new Response('export const shared=true;', {headers:{'Content-Type':'text/javascript','Cache-Control':'no-store'}});
  if(url.pathname==='/demo/')url.pathname='/';
  const asset=await env.ASSETS.fetch(new Request(url, {method:req.method}));
  const response=new Response(asset.body,asset);
  response.headers.set('Cache-Control','private, no-store');
  response.headers.set('Referrer-Policy','no-referrer');
  response.headers.set('X-Content-Type-Options','nosniff');
  response.headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  return response;
}};
