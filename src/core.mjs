import {summarizeFavors} from './favors.mjs';
import lunar from 'lunar-javascript';
import lunarCalendar from './lunar-calendar.mjs';
const names=new Intl.Collator('zh-CN');
const dateCache=new Map();
export const DEFAULTS={intervals:{close:30,regular:90,light:180},interests:[],boostDays:60,boostInterval:30,autoBoost:false,digestLimit:5,notifyHour:9};
export const LABELS={close:'X',regular:'Y',light:'Z'};
export const RATING_TIERS={X:'close',Y:'regular',Z:'light'};
export const ratingLabel=v=>v.rating||'未评级';
export function compareContactRatings(a,b){const order={X:0,Y:1,Z:2};return (order[a.value.rating]??3)-(order[b.value.rating]??3)||names.compare(a.value.name,b.value.name)||a.id.localeCompare(b.id);}
export function rateContact(value,rating,today=day()){if(!['','X','Y','Z'].includes(rating))throw Error('评级无效');return {...value,rating:rating||null,tier:RATING_TIERS[rating]||value.tier||'regular',paused:!RATING_TIERS[rating],interval:null,nextReview:null,ratingSince:today};}
export const day=(now=Date.now())=>new Date(now+8*3600000).toISOString().slice(0,10);
export const plus=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
export function validDay(d){return typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(Date.parse(d))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;}
const text=(v,max=3000)=>typeof v==='string'&&v.length<=max;
export function favorSummaries(rows, today = day()) { return summarizeFavors(rows, today); }
function validFavorTimestamp(timestamp) {
 return timestamp === undefined || (typeof timestamp === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(timestamp)
  && Number.isFinite(Date.parse(timestamp)) && new Date(timestamp).toISOString() === timestamp);
}
function validateFavor(v) {
 if(typeof v.contactId !== 'string' || !/^[\w:-]{1,200}$/.test(v.contactId)) throw Error('请选择联系人');
 if(!['given','received'].includes(v.direction) || !['meal','redPacket','other'].includes(v.category)) throw Error('请选择往来方向和类型');
 if(v.amountCents !== null && (!Number.isSafeInteger(v.amountCents) || v.amountCents <= 0 || v.amountCents > 100_000_000_000)) throw Error('金额须大于零且不超过十亿元');
 if(!validDay(v.date) || v.date > day() || !validFavorTimestamp(v.createdAt)) throw Error('人情日期无效');
 if(v.returnOf != null && (typeof v.returnOf !== 'string' || !/^[\w:-]{1,200}$/.test(v.returnOf))) throw Error('人情回礼编号无效');
 if(v.note !== undefined && !text(v.note)) throw Error('备注过长');
 if(v.settlement != null) {
  const w = v.settlement;
  if(!validDay(w.date) || w.date < v.date || w.date > day() || !Number.isSafeInteger(w.amountCents)
   || w.amountCents < 0 || w.amountCents > v.amountCents || !validFavorTimestamp(w.createdAt)
   || (w.date === v.date && w.createdAt && v.createdAt && w.createdAt < v.createdAt)) throw Error('作结金额或日期无效');
 }
}
export function validate(kind,v){
 if(!v||typeof v!=='object'||Array.isArray(v))throw Error('数据格式不正确');
 if(kind==='contact'){
  if(!text(v.name,80)||!v.name.trim()||!LABELS[v.tier])throw Error('需要姓名和联系档位');
  if(v.rating!==undefined&&v.rating!==null&&!['X','Y','Z'].includes(v.rating))throw Error('评级无效');
  if(v.ratingSince&&!validDay(v.ratingSince))throw Error('日期格式不正确');
  for(const k of ['background','relationship','lastSummary','notes'])if(v[k]!==undefined&&!text(v[k]))throw Error('文字过长');
  if(v.tags!==undefined&&(!Array.isArray(v.tags)||v.tags.length>30||v.tags.some(x=>!text(x,60))))throw Error('标签格式不正确');
  for(const k of ['createdDay','lastContact','lastAttempt','nextReview'])if(v[k]&&!validDay(v[k]))throw Error('日期格式不正确');
  if(v.interval!==undefined&&v.interval!==null&&(!Number.isInteger(v.interval)||v.interval<1||v.interval>730))throw Error('周期应为1—730天');
  if(v.birthdayReminder!==undefined&&typeof v.birthdayReminder!=='boolean')throw Error('生日提醒设置无效');
  if(v.birthday){const b=v.birthday;if(!['solar','lunar'].includes(b.calendar)||!Number.isInteger(b.month)||!Number.isInteger(b.day)||b.month<1||b.month>12||b.day<1||b.day>(b.calendar==='lunar'?30:31))throw Error('生日格式不正确');if(b.calendar==='solar'&&!validDay(`2000-${String(b.month).padStart(2,'0')}-${String(b.day).padStart(2,'0')}`))throw Error('生日不存在');}
 }else if(kind==='favor'){
  validateFavor(v);
 }else if(kind==='interaction'){
  if(!text(v.contactId,100)||!v.contactId||!['contact','attempt'].includes(v.type)||!text(v.summary)||!(validDay(v.date)||(v.legacy===true&&v.date===null))||v.date>day())throw Error('交流记录需要联系人、实际日期和内容');
 }else if(kind==='event'){
  if(!text(v.contactId,100)||!text(v.text)||!v.text.trim()||!validDay(v.date)||!['confirmed','uncertain'].includes(v.confidence)||!text(v.source,200))throw Error('动态需要人物、日期、内容、来源和确认状态');
 }else if(kind==='suggestion'){
  if(!text(v.contactId,100)||!text(v.topic)||!v.topic.trim()||!validDay(v.expires)||!text(v.reason))throw Error('建议需要人物、话题、理由和有效期');
  if(v.links!==undefined&&(!Array.isArray(v.links)||v.links.length>3||v.links.some(x=>{try{return !text(x.title,200)||!validDay(x.date)||new URL(x.url).protocol!=='https:';}catch{return true;}})))throw Error('新闻需要标题、日期和HTTPS原文链接');
 }else if(kind==='settings'){
  if(v.tagLibrary!==undefined&&(!Array.isArray(v.tagLibrary)||v.tagLibrary.length>500||v.tagLibrary.some(t=>!text(t,60)||!t.trim())))throw Error('标签库格式不正确');
  if(!v.intervals||Object.keys(LABELS).some(k=>!Number.isInteger(v.intervals[k])||v.intervals[k]<1||v.intervals[k]>730))throw Error('周期应为1—730天');
  if(!Array.isArray(v.interests)||v.interests.length>30||v.interests.some(x=>!text(x,60)))throw Error('兴趣格式不正确');
  for(const k of ['boostDays','boostInterval'])if(!Number.isInteger(v[k])||v[k]<1||v[k]>365)throw Error('临时关注设置无效');
  if(!Number.isInteger(v.digestLimit)||v.digestLimit<1||v.digestLimit>20||!Number.isInteger(v.notifyHour)||v.notifyHour<0||v.notifyHour>23)throw Error('提醒设置无效');
 }else if(kind==='disposition'){
  if(!text(v.reminderId,200)||!['done','skip','snooze'].includes(v.action)||(v.action==='snooze'&&!validDay(v.until)))throw Error('提醒操作无效');
 }else throw Error('不支持的数据类型');
}
export function birthdayForYear(b,y){
 const key=JSON.stringify([b.calendar,b.month,b.day,!!b.leap,y]);
 if(dateCache.has(key))return dateCache.get(key);
 const result=calculateBirthday(b,y);
 if(dateCache.size>=2048)dateCache.clear();
 dateCache.set(key,result);return result;
}
function calculateBirthday(b,y){
 try{
  if(b.calendar==='lunar'&&lunarCalendar[y]){
   const months=lunarCalendar[y];let month=months[b.leap?-b.month:b.month];
   if(!month||b.day>month[1])month=months[b.month];
   return month&&Number.isInteger(b.day)&&b.day>=1&&b.day<=month[1]?plus(month[0],b.day-1):null;
  }
  if(b.calendar==='lunar'){let m=b.leap?-b.month:b.month;let l;try{l=lunar.Lunar.fromYmd(y,m,b.day);}catch{l=lunar.Lunar.fromYmd(y,b.month,b.day);}const s=l.getSolar();return s.toYmd();}
  const date=`${y}-${String(b.month).padStart(2,'0')}-${String(b.day).padStart(2,'0')}`;
  return validDay(date)?date:b.month===2&&b.day===29?`${y}-02-28`:null;
 }catch{return null;}
}
export function activeBoost(contact,events,settings,today){
 if(!settings.autoBoost)return null;
 const matches=events.filter(e=>e.value.contactId===contact.id&&e.value.confidence==='confirmed'&&e.value.date<=today&&plus(e.value.date,settings.boostDays)>=today).map(e=>({event:e,terms:settings.interests.filter(t=>t.trim()&&e.value.text.toLowerCase().includes(t.trim().toLowerCase()))})).filter(x=>x.terms.length);
 if(!matches.length)return null;matches.sort((a,b)=>b.event.value.date.localeCompare(a.event.value.date));const m=matches[0];return {reason:m.event.value.text,terms:m.terms,expires:plus(m.event.value.date,settings.boostDays),eventId:m.event.id};
}
export function derive(rows,today=day()){
 const live=rows.filter(x=>!x.deleted),settings={...DEFAULTS,...live.find(x=>x.kind==='settings'&&x.id==='main')?.value};
 const events=live.filter(x=>x.kind==='event'),dispositions=new Map(live.filter(x=>x.kind==='disposition').map(x=>[x.value.reminderId,x.value]));let cards=[];
 const group=kind=>{const map=new Map();for(const row of live)if(row.kind===kind){const id=row.value.contactId;if(!map.has(id))map.set(id,[]);map.get(id).push(row);}return map;};
 const interactionIndex=group('interaction'),suggestionIndex=group('suggestion'),eventIndex=group('event'),eventsById=new Map(events.map(e=>[e.id,e]));
 const contacts=live.filter(x=>x.kind==='contact').map(c=>{
  const v=c.value,manual=settings.manualRatings||v.rating!==undefined,enabled=!v.paused&&(!manual||!!RATING_TIERS[v.rating]),boost=activeBoost(c,eventIndex.get(c.id)||[],settings,today),interval=Math.min(v.interval||settings.intervals[RATING_TIERS[v.rating]||v.tier],boost&&!manual?settings.boostInterval:730);
  let due=v.nextReview||plus(v.lastContact||v.ratingSince||v.createdDay||today,interval);
  if(v.lastAttempt&&(!v.lastContact||v.lastAttempt>v.lastContact)&&plus(v.lastAttempt,14)>due)due=plus(v.lastAttempt,14);
  const suggestions=(suggestionIndex.get(c.id)||[]).filter(x=>x.value.expires>=today);
  const topics=suggestions.map(x=>({text:x.value.topic,reason:x.value.reason,links:x.value.links||[],source:'已记录的话题',id:x.id}));
  if(v.lastSummary)topics.push({text:'接续上次聊到的事情：'+v.lastSummary,reason:'来自你保存的最近交流',links:[],source:'记录'});
  if(boost)topics.push({text:'可以关心这段新经历的适应情况：'+boost.reason,reason:'与你关注的 '+boost.terms.join('、')+' 相关；不代表对方愿意提供帮助',links:[],source:'规则匹配'});
  if(!topics.length)topics.push({text:v.relationship?'可以从共同经历自然问候：'+v.relationship:'简单问问最近在忙什么；不必为了联系而凑新闻。',reason:'尚无近期交流记录，使用基础话题',links:[],source:'基础建议'});
  const birthdayEnabled=!!v.birthday&&v.birthdayReminder!==false;
  if(enabled){
   const regular={id:`contact:${c.id}:${due}`,contactId:c.id,name:v.name,kind:'contact',due,reason:v.lastContact?'到了你设定的联系周期':`缺少最近联系日期；${v.nextReview?'按指定提醒日期':v.ratingSince?'暂按评级日期':v.createdDay?'暂按建档日期':'暂按当前日期'}计算`,missingLastContact:!v.lastContact,topics,boost};if(due<=today)cards.push(regular);
   if(boost&&(plus(eventsById.get(boost.eventId).value.date,7)>=today||dispositions.get(`event:${boost.eventId}`)?.action==='snooze'))cards.push({id:`event:${boost.eventId}`,contactId:c.id,name:v.name,kind:'event',due:eventsById.get(boost.eventId).value.date,reason:'近期动态与你的关注相关',topics,boost});
  }
   if(birthdayEnabled){const y=Number(today.slice(0,4));for(const year of [y-1,y,y+1]){const bd=birthdayForYear(v.birthday,year),rid=`birthday:${c.id}:${bd}`,deferred=dispositions.get(rid)?.action==='snooze';if(bd&&(bd===today||bd===plus(today,1)||deferred))cards.push({id:rid,contactId:c.id,name:v.name,kind:'birthday',due:bd,reason:bd===today?'今天生日':bd>today?'明天生日':'之前延期的生日问候',topics:[{text:bd<today?'生日已过，可以补一句祝福，再关心近况。':'可以送上一句生日祝福，再接续近况。',reason:'来自已记录的生日',links:[],source:'生日'}],boost});}}
  const timeline=(interactionIndex.get(c.id)||[]).sort((a,b)=>(b.value.date||'').localeCompare(a.value.date||'')||(b.value.createdAt||'').localeCompare(a.value.createdAt||'')||b.id.localeCompare(a.id));
  return {...c,boost,due,topics,enabled,birthdayEnabled,interval,timeline};
 });
 const teacherHoliday=teachersDay(contacts,today);
 if(teacherHoliday.active&&teacherHoliday.recipients.length)cards.push({id:teacherHoliday.id,contactId:'group:teachers-day',name:`教师节 · ${teacherHoliday.recipients.length} 位老师`,kind:'holiday',due:teacherHoliday.date,reason:teacherHoliday.date===today?'今天教师节，可以集中准备祝福':'明天教师节，可以提前准备祝福',recipients:teacherHoliday.recipients,topics:[{text:'老师，教师节快乐！感谢您之前的指导，祝您工作顺利、生活愉快。',reason:'通用草稿，可加上姓名和一件真实的共同经历',links:[],source:'节日祝福'}]});
 const specialDays=upcomingSpecialDays(contacts,today);
 for(const h of specialDays.filter(h=>h.kind==='holiday'&&h.key!=='teachers-day'&&h.active))if(contacts.length)cards.push({id:h.id,contactId:'group:'+h.key,name:h.name,kind:'holiday',holidayKey:h.key,due:h.date,reason:(h.date===today?'今天':'明天')+h.name+'，可以挑几位联系人送上祝福',recipients:[],topics:[{text:h.greeting,reason:'',links:[],source:'节日祝福'}]});
 cards=cards.filter(c=>{const d=dispositions.get(c.id);return !d||(d.action==='snooze'&&d.until<=today);});
 const priority={holiday:0,birthday:1,event:2,contact:3};cards.sort((a,b)=>priority[a.kind]-priority[b.kind]||a.due.localeCompare(b.due));
 // One person appears once; birthday/event takes precedence without losing the routine reason.
 const merged=new Map();for(const c of cards){if(!merged.has(c.contactId))merged.set(c.contactId,{...c,relatedIds:[c.id],reasons:[c.reason]});else{const m=merged.get(c.contactId);m.relatedIds.push(c.id);m.reasons.push(c.reason);}}
 return {contacts,cards:prioritizeCards([...merged.values()],contacts),settings,teacherHoliday,specialDays};
}

export function upcomingBirthdays(contacts,today=day()){
 const year=Number(today.slice(0,4));
 return contacts.filter(c=>!c.deleted&&c.value.birthday&&c.value.birthdayReminder!==false).map(c=>{
  const dates=[year-1,year,year+1,year+2].map(y=>birthdayForYear(c.value.birthday,y)).filter(d=>d&&d>=today).sort();
  const date=dates[0];return date?{id:c.id,name:c.value.name,calendar:c.value.birthday.calendar,date,days:Math.round((Date.parse(date+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000)}:null;
 }).filter(Boolean).sort((a,b)=>a.date.localeCompare(b.date)||names.compare(a.name,b.name));
}

// The tag opts a person into the annual group, independently of routine ratings.
export function teachersDay(contacts,today=day()){
 const year=Number(today.slice(0,4)),date=`${today<=`${year}-09-10`?year:year+1}-09-10`;
 const recipients=contacts.filter(c=>!c.deleted&&(c.value.tags||[]).includes('老师')).map(c=>({id:c.id,name:c.value.name})).sort((a,b)=>names.compare(a.name,b.name));
 return {id:`holiday:teachers-day:${date}`,date,active:today===date||plus(today,1)===date,recipients};
}
export function dismissHoliday(rows,id,today=day()){
 const card=derive(rows,today).cards.find(c=>c.kind==='holiday'&&c.id===id);
 return card?[{kind:'disposition',id,value:{reminderId:id,action:'done'}}]:[];
}

// Keep birthdays and festivals first; other reminders follow strict rating order.
export function prioritizeCards(cards,contacts){
 const byId=new Map(contacts.map(c=>[c.id,c.value]));
 const urgent=[],groups={X:[],Y:[],Z:[],none:[]};
 for(const card of cards){const v=byId.get(card.contactId)||{};if(card.kind==='birthday'||card.kind==='holiday')urgent.push(card);else(groups[v.rating]||groups.none).push(card);}
 const routine=['X','Y','Z','none'].flatMap(key=>groups[key].sort((a,b)=>a.due.localeCompare(b.due)));
 return [...urgent,...routine];
}
export function contactSearchText(c){return [c.value.name,c.value.relationship,c.value.background,c.value.notes,c.value.lastSummary,...(c.value.tags||[]),...(c.timeline||[]).map(r=>r.value.summary)].filter(Boolean).join(' ').toLocaleLowerCase();}

// Keep the prior entry point compatible with existing teacher-day consumers.
export const dismissTeacherHoliday=dismissHoliday;
const GREETING_HOLIDAYS=[
 {key:'new-year',name:'元旦',calendar:'solar',month:1,day:1,greeting:'新年快乐！祝你新的一年顺心如意，平安喜乐。'},
 {key:'spring-festival',name:'春节',calendar:'lunar',month:1,day:1,greeting:'新春快乐！祝你和家人身体健康，阖家幸福，新的一年万事顺意。'},
 {key:'dragon-boat',name:'端午节',calendar:'lunar',month:5,day:5,greeting:'端午安康！愿你和家人平安健康，假期好好休息。'},
 {key:'mid-autumn',name:'中秋节',calendar:'lunar',month:8,day:15,greeting:'中秋快乐！祝你和家人团圆安康，事事顺心。'},
 {key:'national-day',name:'国庆节',calendar:'solar',month:10,day:1,greeting:'国庆快乐！祝你假期愉快，好好休息，最近一切顺利。'}
];
export function upcomingSpecialDays(contacts,today=day()){
 const year=Number(today.slice(0,4));
 const holidays=GREETING_HOLIDAYS.map(h=>{
  const date=[year-1,year,year+1,year+2].map(y=>birthdayForYear(h,y)).filter(d=>d&&d>=today).sort()[0];
  return {...h,id:`holiday:${h.key}:${date}`,kind:'holiday',date,active:date===today||date===plus(today,1)};
 });
 const teacher=teachersDay(contacts,today);
 if(teacher.recipients.length)holidays.push({...teacher,kind:'holiday',key:'teachers-day',name:'教师节',greeting:'老师，教师节快乐！感谢您之前的指导，祝您工作顺利、生活愉快。'});
 return [...holidays,...upcomingBirthdays(contacts,today).map(b=>({...b,kind:'birthday',contactId:b.id,id:`birthday:${b.id}:${b.date}`}))].map(h=>({...h,days:Math.round((Date.parse(h.date+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000)})).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}
