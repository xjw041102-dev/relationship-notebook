import {derive,day,plus,validDay} from './core.js';
export function planAction(rows,{id,type,summary='',until,date},today=day()){
 const d=derive(rows,today),c=d.contacts.find(x=>x.id===id),card=d.cards.find(x=>x.contactId===id);if(!c)throw Error('联系人不存在');
 if(!['contact','attempt','snooze','skip'].includes(type))throw Error('操作无效');
 if(type==='snooze'&&(!validDay(until)||until<=today))throw Error('请选择今天之后的日期');
 date=date||today;if(['contact','attempt'].includes(type)&&(!validDay(date)||date>today))throw Error('请选择不晚于今天的实际日期');
 const changes=[],contact=value=>changes.push({kind:'contact',id,value});
 if(['contact','attempt'].includes(type)){
  // Preserve the pre-timeline summary once, without inventing a date.
  const legacyId='legacy:'+id;
  if(c.value.lastSummary&&!rows.some(r=>r.kind==='interaction'&&r.id===legacyId)&&!c.timeline?.some(r=>r.value.type==='contact'))changes.push({kind:'interaction',id:legacyId,value:{contactId:id,type:'contact',date:c.value.lastContact||null,summary:c.value.lastSummary,legacy:true,createdAt:new Date().toISOString()}});
  changes.push({kind:'interaction',id:crypto.randomUUID(),value:{contactId:id,type,date,summary,createdAt:new Date().toISOString()}});
 }
 if(type==='contact'&&(!c.value.lastContact||date>=c.value.lastContact))contact({...c.value,lastContact:date,lastAttempt:c.value.lastAttempt>date?c.value.lastAttempt:null,nextReview:date===today?null:c.value.nextReview,lastSummary:summary});
 if(type==='attempt'&&(!c.value.lastAttempt||date>=c.value.lastAttempt))contact({...c.value,lastAttempt:date,...(summary?{notes:summary}:{})});
 if(type==='skip'&&card?.relatedIds.some(x=>x.startsWith('contact:')))contact({...c.value,nextReview:plus(today,c.interval)});
 if(type==='snooze'&&(!card||card.relatedIds.some(x=>x.startsWith('contact:'))))contact({...c.value,nextReview:until});
 for(const rid of card?.relatedIds||[]){if(['contact','attempt'].includes(type)&&date!==today)continue;if(type==='attempt'&&rid.startsWith('birthday:'))continue;changes.push({kind:'disposition',id:rid,value:{reminderId:rid,action:type==='snooze'?'snooze':type==='skip'?'skip':'done',...(type==='snooze'?{until}:{})}});}
 return changes;
}
