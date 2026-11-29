import test from 'node:test';
import assert from 'node:assert/strict';
import {derive,rateContact,validate} from '../src/core.mjs';
import {networkModel} from '../public/network.js';
import {planTags,STARTER_TAGS} from '../public/tag-logic.js';
const person=(id,value)=>({kind:'contact',id,value:{name:'虚构人物',tier:'regular',...value},deleted:false});
test('首次打开没有联系人和私人标签',()=>{
 assert.equal(derive([]).contacts.length,0);
 assert.deepEqual(STARTER_TAGS,[]);
});
test('周期可调，关闭周期以后仍然可以收到生日提醒',()=>{
 const value=rateContact({name:'虚构人物',tier:'regular',lastContact:'2026-03-01'},'X','2026-03-01');
 const c=person('p',{...value,interval:40});
 assert.equal(derive([c],'2026-04-10').contacts[0].due,'2026-04-10');
 c.value={...rateContact(c.value,''),birthday:{calendar:'solar',month:4,day:10},birthdayReminder:true};
 assert(derive([c],'2026-04-10').cards.some(x=>x.kind==='birthday'));
});
test('批量打标签后，关系图包含对应连接',()=>{
 const c=person('p',{rating:'X'});const [changed]=planTags([c],['p'],['纸艺社']);
 const graph=networkModel([changed]);
 assert(graph.nodes.some(x=>x.name==='纸艺社'));assert(graph.links.length>=2);
});
test('回礼按次数抵消，金额可以留空',()=>{
 const contact=person('p',{});
 const favors=['received','given'].map((direction,i)=>({kind:'favor',id:'f'+i,value:{date:'2025-03-01',direction,amountCents:i?null:6500,contactId:'p',category:'meal'}}));
 for(const f of favors)assert.doesNotThrow(()=>validate('favor',f.value));
});
test('回礼次数与未知金额分别计算',async()=>{
 const {favorSummaries}=await import('../src/core.mjs');
 const rows=['received','given'].map((direction,i)=>({kind:'favor',id:String(i),value:{contactId:'p',date:'2025-03-01',category:'meal',direction,amountCents:i?null:2500}}));
 const s=favorSummaries([person('p',{}),...rows],'2025-03-02').get('p');
 assert.equal(s.turnBalance,0);assert.equal(s.entries.length,2);
});
test('助手先确认重名，重复操作只留一笔',async()=>{
 const {prepareFavor}=await import('../cloud/assistant.mjs');
 const rows=[person('a',{name:'虚构甲'}),person('b',{name:'虚构乙'})];
 const input={requestId:'fixture-001',name:'虚构',category:'meal',direction:'received'};
 assert.equal(prepareFavor(rows,input).result.status,'choose_contact');
 const {row}=prepareFavor(rows,{...input,contactId:'a'});assert.equal(row.value.amountCents,null);
 assert.equal(prepareFavor([...rows,row],input).result.status,'already_processed');
});
