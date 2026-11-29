import {day,derive,validate} from '../src/core.mjs';
import {favorReminder} from '../src/favor-reminder.mjs';

export function reminders(rows){
  const today=day(),{cards,settings}=derive(rows,today);
  return {date:today,contacts:cards.slice(0,settings.digestLimit).map(({name,reason})=>({name,reason})),monthly:favorReminder(rows,today)};
}

export function prepareFavor(rows,input){
  if(typeof input?.requestId!=='string'||!/^[-\w]{1,100}$/.test(input.requestId))throw Error('requestId 无效');
  const id='assistant:'+input.requestId;
  const prior=rows.find(r=>r.kind==='favor'&&r.id===id);
  if(prior)return {result:{status:'already_processed',id}};
  if(typeof input.name!=='string'||!input.name.trim()||input.name.length>80)throw Error('需要联系人姓名');
  const normalize=s=>s.trim().normalize('NFKC').toLowerCase();
  const matches=rows.filter(r=>r.kind==='contact'&&!r.deleted&&normalize(r.value.name).includes(normalize(input.name)));
  const c=input.contactId?matches.find(r=>r.id===input.contactId):matches.length===1?matches[0]:null;
  if(!c)return {result:{status:matches.length?'choose_contact':'no_match',candidates:matches.slice(0,12).map(r=>({id:r.id,name:r.value.name,tags:r.value.tags||[]}))}};
  const value={contactId:c.id,direction:input.direction,category:input.category||'meal',amountCents:input.amountCents??null,date:input.date??day(),createdAt:new Date().toISOString()};
  validate('favor',value);
  return {row:{kind:'favor',id,value,deleted:false,version:crypto.randomUUID()},result:{status:'saved',id,contactId:c.id}};
}
