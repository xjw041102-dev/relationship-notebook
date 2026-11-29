import {networkModel,graphMarkup,RATING_NODE_STYLES} from './network.js';
import {mountNetwork} from './graph-engine.js';
import {STARTER_TAGS,cleanTag,uniqueTags,tagLibrary,tagGroup,planTags,planLibraryEdit} from './tag-logic.js';
import {favorPanel,favorPersonEntry,bindFavors} from './favors-ui.js';
import {favorSummaries,derive,day,plus,DEFAULTS,LABELS,validate,RATING_TIERS,ratingLabel,rateContact,compareContactRatings,dismissHoliday,contactSearchText} from './core.js';
import {cloud,demo,preferenceKey,transaction,applyChanges,onChange,readBackup} from './notebook.js';
import {sampleRows} from './demo.js';
import {planAction} from './action-logic.js';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const initial=await transaction().catch(error=>{
 document.querySelector('#content').textContent=error.message;throw error;
});
let state=initial,page='today',filter='',action=null,peopleFilter='all',todayFilter='all',showAll=false,undoBatch=null,settingsDirty=false;
let searchComposing=false,searchTimer=null;

let selectedPeople=new Set(),tagFilter='',bulkMode=false,editorTags=new Set(),editorLibrary=[],tagSession=null;
let peopleView=localStorage.getItem(preferenceKey('view'))||'list',ratingFilter='',graphPage=0,hideUntagged=false,networkController=null;
const graphPrefsKey=preferenceKey('filters');
let storedGraph={};try{storedGraph=JSON.parse(localStorage.getItem(graphPrefsKey)||'{}')||{};}catch{}
let graphRatings=Array.isArray(storedGraph.ratings)?['X','Y','Z','none'].filter(r=>storedGraph.ratings.includes(r)):['X','Y','Z'];
let graphMode=storedGraph.mode==='favors'?'favors':'rating';
function readScope(source){
  return {tag:typeof source.tag==='string'?source.tag:'',query:typeof source.query==='string'?source.query:'',
    onlyMatches:source.onlyMatches===true,hideUntagged:source.hideUntagged===true};
}
const graphScopes={rating:readScope(storedGraph),favors:readScope(storedGraph.favorScope||{})};
const ratingSets={rating:graphRatings,favors:Array.isArray(storedGraph.favorRatings)?['X','Y','Z','none'].filter(r=>storedGraph.favorRatings.includes(r)):['X','Y','Z','none']};
let graphTag,graphQuery,graphOnlyMatches;
function loadGraphScope(){
  graphRatings=ratingSets[graphMode];
  ({tag:graphTag,query:graphQuery,onlyMatches:graphOnlyMatches,hideUntagged}=graphScopes[graphMode]);
}
loadGraphScope();
function persistGraphPrefs(){
  graphScopes[graphMode]={tag:graphTag,query:graphQuery,onlyMatches:graphOnlyMatches,hideUntagged};
  ratingSets[graphMode]=graphRatings;
  try{localStorage.setItem(graphPrefsKey,JSON.stringify({...graphScopes.rating,ratings:ratingSets.rating,favorScope:graphScopes.favors,favorRatings:ratingSets.favors,mode:graphMode}));}catch{}
}

if(demo && !state.revision)state=await transaction(book=>book.revision?book:{rows:sampleRows()});
async function reloadBook(){
 if(settingsDirty || document.querySelector('dialog[open]'))return;
 const latest=await transaction();
 if(latest.revision!==state.revision){state=latest;undoBatch=null;render();}
}
function message(s){$('#message-text').textContent=s;$('#message').hidden=!s;$('#undo').hidden=!undoBatch;}
function localRows(){return state.rows;}
function data(){return derive(localRows());}
function row(kind,id){return localRows().find(r=>r.kind===kind&&r.id===id);}
function chatRecency(v){
 const h=v.chatHistory;
 if(v.lastContact&&(!h?.usedAsContactBaseline||v.lastContact!==h.observedDate))return '上次交流 '+v.lastContact;
 if(h?.status==='observed')return '最近消息 '+h.observedDate+(h.messageType==='system'?' · 系统提示':h.messageType==='tickle'?' · 拍一拍':'');
 if(h?.status==='not_seen_since_cutoff')return h.coveredSince+'以来未见聊天';
 if(h?.status==='needs_identity_review')return '';
 return v.lastContact?'上次交流 '+v.lastContact:'';
}

async function saveMany(changes,canUndo=false){
 const expected=state.rows;
 const updated=await transaction(book=>({rows:applyChanges(book.rows,changes,expected)}));
 undoBatch=canUndo?changes.map(c=>({kind:c.kind,id:c.id,previous:expected.find(r=>r.kind===c.kind&&r.id===c.id),version:updated.rows.find(r=>r.kind===c.kind&&r.id===c.id).version})):null;
 state=updated;render();
}
async function save(kind,id,value,deleted=false){return saveMany([{kind,id,value,deleted}]);}
async function undoLast(){
 if(!undoBatch)return;
 if(undoBatch.some(x=>row(x.kind,x.id)?.version!==x.version)){undoBatch=null;message('这份记录已再次修改，请打开联系人查看。');return;}
 const changes=undoBatch.map(x=>({kind:x.kind,id:x.id,value:x.previous?.value||null,deleted:!x.previous||!!x.previous.deleted}));
 await saveMany(changes);message('已撤销，恢复到操作前。');
}
const fmt=d=>d?(d.slice(0,4)===day().slice(0,4)?'':d.slice(0,4)+'年')+Number(d.slice(5,7))+'月'+Number(d.slice(8,10))+'日':'未记录';
const stamp=d=>d?new Date(d).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'尚无记录';
function topic(t){return `<div class="topic"><p>${esc(t.text)}</p><small>${esc(t.reason)}</small>${(t.links||[]).map(l=>`<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.title)} · ${esc(l.date)} ↗</a>`).join('')}</div>`;}
function avatarTone(id){let h=0;for(const c of String(id))h=(h*31+c.codePointAt(0))>>>0;return h%6;}
function tagTone(t){return /待核|待补/.test(t)?'tag-review':/同名|身份/.test(t)?'tag-identity':t==='录屏导入'?'tag-import':'';}
function reminderCard(c,d){if(c.kind==='holiday')return `<article class="card holiday-card"><div class="section-title"><h2>${esc(c.name)}</h2><span class="badge birthday">节日提醒</span></div><p class="reason">${esc(c.reason)}</p><details class="topic-details"><summary>查看祝福草稿</summary>${c.topics.map(topic).join('')}</details><div class="actions">${c.contactId==='group:teachers-day'?'<button data-open-teachers="1">查看老师名单</button>':'<button data-holiday-people="1">挑选联系人</button>'}<button class="secondary" data-dismiss-holiday="${esc(c.id)}">本次已处理</button></div></article>`;const p=d.contacts.find(p=>p.id===c.contactId)?.value||{};return `<article class="card rated-${p.rating||'none'}" data-contact="${esc(c.contactId)}"><div class="card-head"><div class="avatar avatar-${avatarTone(c.contactId)}" aria-hidden="true">${esc(Array.from(c.name)[0]||'')}</div><div class="card-identity"><button class="person-name" data-detail="${esc(c.contactId)}">${esc(c.name)}</button><div class="person-meta"><span class="rating-pill">${esc(ratingLabel(p))}</span>${p.relationship?` <span>${esc(p.relationship)}</span>`:''}<span class="meta-date">上次交流 ${esc(p.lastContact?fmt(p.lastContact):'未记录')}</span></div></div><span class="badge ${c.kind}">${c.kind==='birthday'?'生日':c.kind==='event'?'新近况':'周期提醒'}</span></div><p class="reason">${esc(c.reasons.join(' · '))}</p>${!p.lastContact?`<button class="secondary baseline-shortcut" data-baseline="${esc(c.contactId)}">补充最近联系日期</button>`:''}${p.lastSummary?`<p class="last-chat"><span>上次聊到</span>${esc(p.lastSummary)}</p>`:''}<details class="topic-details"><summary>看看可以聊什么</summary>${c.topics.map(topic).join('')}${c.boost?`<p class="muted">这段近况与你的兴趣相关，临时关注至 ${esc(fmt(c.boost.expires))}。</p>`:''}</details><div class="card-bottom"><div class="actions"><button data-action="contact" data-id="${esc(c.contactId)}">记一次联系</button><button class="secondary" data-action="snooze" data-id="${esc(c.contactId)}">稍后提醒</button></div><details class="more-menu"><summary aria-label="${esc(c.name)}的更多操作">更多 ···</summary><div class="menu-items"><button data-action="attempt" data-id="${esc(c.contactId)}">已发消息，等回复</button><button data-action="skip" data-id="${esc(c.contactId)}">跳过这次提醒</button><button data-edit="${esc(c.contactId)}">调整联系安排</button><button class="delete-contact" data-delete-person="${esc(c.contactId)}">删除联系人</button></div></details></div></article>`;}
function empty(title,description,button='新增联系人',attr='data-new="1"'){return `<div class="empty"><div class="empty-icon" aria-hidden="true">${data().contacts.length?'✓':'＋'}</div><h2>${title}</h2><p>${description}</p><button ${attr}>${button}</button></div>`;}

function specialDaysPanel(d){
 const all=d.specialDays,near=all.filter(x=>x.days<=30),shown=near.length?near:all.slice(0,1),later=all.filter(x=>!shown.includes(x));
 const item=x=>`<div class="birthday-row special-day-row"><div><span class="occasion-icon" aria-hidden="true">${x.kind==='birthday'?'🎂':'✦'}</span><button class="person-name" ${x.kind==='birthday'?`data-detail="${esc(x.contactId)}"`:`data-special-day="${esc(x.id)}"`}>${esc(x.name)}${x.kind==='birthday'?' · 生日':''}</button></div><span>${esc(fmt(x.date))}</span><small>${x.days===0?'今天':x.days===1?'明天':x.days+' 天后'}</small></div>`;
 return `<section class="birthday-overview special-days" aria-label="特殊日"><div class="section-title"><h2>特殊日</h2><button class="secondary" data-add-birthday="1">添加生日</button><span class="muted">生日 ${all.filter(x=>x.kind==='birthday').length} 人 · 节日 ${all.filter(x=>x.kind==='holiday').length} 项</span></div>${shown.map(item).join('')}${later.length?`<details><summary>查看之后的 ${later.length} 项特殊日</summary>${later.map(item).join('')}</details>`:''}</section>`;
}
function openSpecialDay(id){const h=data().specialDays.find(x=>x.id===id&&x.kind==='holiday');if(!h)return;$('#special-day-title').textContent=h.name;$('#special-day-date').textContent=fmt(h.date);$('#special-day-greeting').textContent=h.greeting;const b=$('#special-day-people');b.textContent=h.key==='teachers-day'?'查看老师名单':'挑选联系人';b.dataset.holidayKey=h.key;$('#special-day-dialog').showModal();}

function timelineMarkup(c){const entries=c.timeline||[];if(!entries.length)return '';const item=r=>`<article class="timeline-entry"><div><time>${esc(r.value.date||'日期未记录')}</time><span>${r.value.legacy?'原有记录':r.value.type==='attempt'?'发出消息':'实际交流'}</span></div><p>${esc(r.value.summary||'未填写内容')}</p></article>`;return `<section class="detail-section"><h3>交流时间线 · ${entries.length} 条</h3>${entries.slice(0,3).map(item).join('')}${entries.length>3?`<details><summary>查看更早的 ${entries.length-3} 条</summary>${entries.slice(3).map(item).join('')}</details>`:''}</section>`;}
function openTrash(){if($('#person-detail').open)$('#person-detail').close();const deleted=localRows().filter(r=>r.kind==='contact'&&r.deleted).sort((a,b)=>(b.value?.deletedAt||b.updated_at||'').localeCompare(a.value?.deletedAt||a.updated_at||''));$('#trash-content').innerHTML=deleted.map(r=>`<div class="trash-row"><div><strong>${esc(r.value?.name||'资料不可用')}</strong><p class="muted">${r.value?.deletedAt?'删除于 '+esc(stamp(r.value.deletedAt)):'已保留删除前资料'}</p></div><button class="secondary" data-restore-person="${esc(r.id)}" ${r.value?.name?'':'disabled'}>恢复</button></div>`).join('')||'<p class="muted">没有已删除的联系人。</p>';if(!$('#trash-dialog').open)$('#trash-dialog').showModal();}
const favorUI=bindFavors({getRows:localRows,getContacts:()=>localRows().filter(r=>r.kind==='contact'&&!r.deleted),row,saveMany,render,message});
function refreshFavorViews(){
  const detail=$('#person-detail');
  if(detail.open&&detail.dataset.contactId)showPerson(detail.dataset.contactId,false);
  favorUI.refreshHistory();
}
function render(){
 if(searchComposing)return;
 const detailId=$('#person-detail').open&&$('#person-detail').classList.contains('graph-drawer')?$('#person-detail').dataset.contactId:null;
 if($('#birthday-dialog').open||$('#special-day-dialog').open||$('#trash-dialog').open||$('#delete-person-dialog').open||$('#editor').open||$('#action-dialog').open||($('#person-detail').open&&!detailId)||$('#baseline-dialog').open||$('#tag-dialog').open||(page==='settings'&&settingsDirty))return;
 persistGraphPrefs();
 if(networkController){networkController.destroy();networkController=null;}
 document.body.classList.toggle('graph-mode',page==='people'&&peopleView==='graph');
 if(page!=='people'||peopleView!=='graph')document.body.classList.remove('graph-expanded');
 const openedTopics=[...document.querySelectorAll('.card:has(.topic-details[open])')].map(x=>x.dataset.contact);
 const d=data();$('#today-date').textContent=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'long',day:'numeric',weekday:'long'}).format(new Date());$('#due-count').textContent=d.cards.length;$('#page-title').textContent={today:'待联系',people:'联系人',settings:'设置'}[page];document.querySelectorAll('nav button').forEach(b=>{b.classList.toggle('active',b.dataset.page===page);b.setAttribute('aria-current',b.dataset.page===page?'page':'false');});
 if(page==='today'){
  if(!d.contacts.length){$('#content').innerHTML=empty('先记住一位想保持联系的人','填个名字、选好联系节奏，就可以开始。生日和背景随时补充。')+'<div class="empty-steps"><span>01 记住对方</span><span>02 合适时提醒</span><span>03 留一句交流记录</span></div>';return;}
  const occasions=specialDaysPanel(d);
  const filtered=d.cards.filter(c=>todayFilter==='all'||c.relatedIds.some(id=>todayFilter==='special'?/^(birthday|holiday):/.test(id):id.startsWith(todayFilter+':'))),cards=showAll?filtered:filtered.slice(0,d.settings.digestLimit);
  $('#content').innerHTML=`<div class="count-strip"><span><strong>${d.cards.length}</strong>项待留意</span><span><strong>${d.cards.filter(c=>c.relatedIds.some(x=>/^(birthday|holiday):/.test(x))).length}</strong>项特殊日提醒</span><span>${d.contacts.length} 位联系人</span></div><div class="filter-tabs" aria-label="提醒筛选">${[['all','全部'],['special','特殊日'],['event','新近况'],['favors','人情往来']].map(([k,l])=>`<button data-today-filter="${k}" class="${todayFilter===k?'active':''}" aria-pressed="${todayFilter===k}">${l}</button>`).join('')}</div>${todayFilter==='favors'?favorPanel(localRows()):`${cards.length?`<div class="section-title"><h2>先看这 ${cards.length} 项</h2><span class="muted">有空再联系，也可以往后放</span></div><div class="cards">${cards.map(c=>reminderCard(c,d)).join('')}</div>${filtered.length>cards.length?`<button id="show-all" class="secondary show-all">查看另外 ${filtered.length-cards.length} 项</button>`:''}`:todayFilter==='special'?'':empty(todayFilter==='all'?'暂时没有需要提醒的联系':'这里暂时没有提醒',todayFilter==='all'?'之后有生日、新近况或到期联系，会在这里出现。':'可以切回全部，看看其他联系建议。',todayFilter==='all'?'查看联系人':'查看全部',todayFilter==='all'?'data-page="people"':'data-today-filter="all"')}${occasions}`}`;
 }else if(page==='people'){renderPeople(d);
 }else renderSettings(d);
 if(detailId){if(page==='people'&&peopleView==='graph')showPerson(detailId,false);else $('#person-detail').close();}
 for(const card of document.querySelectorAll('.card'))if(openedTopics.includes(card.dataset.contact))card.querySelector('.topic-details').open=true;
}
function ratingOptions(value,short=false){return [['','未评级'],['X','优先联系'],['Y','持续联系'],['Z','保持联系']].map(([k,t])=>`<option value="${k}" ${value===k?'selected':''}>${k?(short?k:k+' · '+t):t}</option>`).join('');}
function ratingSelect(c){return `<label class="quick-rating rating-${c.value.rating||'none'}"><span>评级</span><select data-rating="${esc(c.id)}" aria-label="${esc(c.value.name)}的评级">${ratingOptions(c.value.rating||'')}</select></label>`;}
function contactStatus(c){const status=!c.value.rating?'未评级 · 周期提醒未开启':!c.enabled?'周期提醒已暂停':'下次联系 '+fmt(c.due);return status+(c.birthdayEnabled?' · 生日提醒已开启':'');}
// Keep the search input mounted: IME composition and selection belong to this DOM node.
function renderPeopleContent(markup){
 const content=$('#content'),template=document.createElement('template');template.innerHTML=markup;
 const current=content.querySelector('.toolbar'),next=template.content.querySelector('.toolbar');
 if(!current||current.dataset.view!==peopleView){content.replaceChildren(template.content);$('#search').closest('.toolbar').dataset.view=peopleView;return;}
 const input=current.querySelector('#search'),replacement=next.querySelector('#search');
 if(input.value!==replacement.value)input.value=replacement.value;
 for(const child of [...current.children])if(child!==input)child.remove();
 for(const child of [...next.children])if(child!==replacement)current.append(child);
 for(const child of [...content.childNodes])if(child!==current)child.remove();
 let after=false;for(const child of [...template.content.childNodes]){if(child===next){after=true;continue;}after?content.append(child):content.insertBefore(child,current);}
}
function renderPeople(d){
 const activeTag=peopleView==='graph'?graphTag:tagFilter,activeQuery=peopleView==='graph'?graphQuery:filter;
 const dueIds=new Set(d.cards.map(c=>c.contactId));
 const base=d.contacts.filter(c=>(peopleView==='graph'||!ratingFilter||(ratingFilter==='none'?!c.value.rating:c.value.rating===ratingFilter))&&(peopleView==='graph'||peopleFilter==='all'||peopleFilter==='due'&&dueIds.has(c.id)||peopleFilter==='paused'&&!c.enabled));
 const people=base.filter(c=>(!activeTag||(activeTag==='__untagged__'?!(c.value.tags||[]).length:(c.value.tags||[]).includes(activeTag)))&&contactSearchText(c).includes(activeQuery.toLowerCase())).sort(compareContactRatings);
 const library=tagLibrary(d.settings,d.contacts),counts=new Map(library.map(t=>[t,0]));for(const c of d.contacts)for(const t of c.value.tags||[])counts.set(t,(counts.get(t)||0)+1);
 const untaggedCount=d.contacts.filter(c=>!(c.value.tags||[]).length).length;
 const model=networkModel(base,{mode:graphMode,favors:graphMode==='favors'?favorSummaries(localRows()):undefined,tag:activeTag,query:activeQuery,hideUntagged,ratings:graphRatings,searchMode:graphOnlyMatches?'filter':'highlight'});
 renderPeopleContent(`<div class="people-heading"><div class="view-switch" aria-label="联系人视图"><button data-people-view="list" aria-pressed="${peopleView==='list'}" class="${peopleView==='list'?'active':''}">☷ 列表</button><button data-people-view="graph" aria-pressed="${peopleView==='graph'}" class="${peopleView==='graph'?'active':''}">◎ 关系图</button></div><span class="muted">${d.contacts.length} 位联系人 · ${d.contacts.filter(c=>!c.value.rating).length} 位未评级 · ${untaggedCount} 位未打标签</span></div><div class="toolbar"><input id="search" aria-label="搜索联系人" placeholder="搜索姓名、标签、背景或交流记录" value="${esc(activeQuery)}" type="search" autocomplete="off"><button class="secondary" id="manage-tags">标签管理</button><button class="ghost" id="open-trash">已删除</button>${peopleView==='graph'?'<button class="secondary" id="graph-sync" aria-label="刷新资料">刷新</button>':''}${peopleView==='list'?`<button class="secondary" id="toggle-bulk">${bulkMode?'结束多选':'批量打标签'}</button>`:''}</div><div class="tag-filter-bar"><label>圈子<select id="tag-filter"><option value="">全部标签</option><option value="__untagged__" ${activeTag==='__untagged__'?'selected':''}>未打标签 (${untaggedCount})</option>${library.map(t=>`<option value="${esc(t)}" ${activeTag===t?'selected':''}>${esc(t)} (${counts.get(t)||0})</option>`).join('')}</select></label>${peopleView==='graph'?`<div class="graph-rating-filters" role="group" aria-label="评级筛选，可多选"><span>评级 <small>可多选</small></span><button type="button" id="graph-all-ratings" class="secondary" ${graphRatings.length===4?'disabled':''}>全选</button>${Object.entries(RATING_NODE_STYLES).map(([k,v])=>`<label class="graph-rating-choice graph-rating-${k} ${graphRatings.includes(k)?'selected':''}"><input type="checkbox" data-graph-rating="${k}" ${graphRatings.includes(k)?'checked':''}><i></i>${esc(v.label)}</label>`).join('')}</div>`:`<label>评级<select id="rating-filter"><option value="">全部评级</option>${[['X','X · 优先联系'],['Y','Y · 持续联系'],['Z','Z · 保持联系'],['none','未评级']].map(([k,t])=>`<option value="${k}" ${ratingFilter===k?'selected':''}>${t}</option>`).join('')}</select></label>`}<span class="muted">${peopleView==='graph'?model.count:people.length} 人${peopleView==='graph'?` · 全部 ${untaggedCount} 人未打标签`:''}</span></div>${peopleView==='graph'?`<div class="graph-filter-summary"><button class="secondary" id="graph-rated-only">已评级的人</button><span>当前：${esc(activeTag==='__untagged__'?'未打标签':activeTag||'全部圈子')} · ${graphRatings.length===4?'全部评级':graphRatings.length?graphRatings.map(r=>r==='none'?'未评级':r).join(' / '):'未选择评级'}${hideUntagged?' · 只看已打标签':''}</span><button class="ghost" id="clear-people-filters">清除筛选</button></div>${graphQuery?`<div class="graph-search-results"><span>找到 ${model.matches.length} 人</span><label class="check"><input id="graph-only-matches" type="checkbox" ${graphOnlyMatches?'checked':''}>只看搜索结果</label>${model.nodes.filter(n=>n.matched).slice(0,5).map(n=>`<button class="secondary" data-locate-person="${esc(n.contactId)}">${esc(n.name)}</button>`).join('')}${model.matches.length===0?'<small>当前范围内没有匹配，可清除筛选查看全部。</small>':''}</div>`:''}${graphMarkup(model,esc)}`:`${bulkMode?`<div class="bulk-bar"><label class="check"><input id="select-visible" type="checkbox" ${people.length&&people.every(c=>selectedPeople.has(c.id))?'checked':''}>选择当前结果</label><span>已选 ${selectedPeople.size} 人</span><button id="bulk-tags" ${selectedPeople.size?'':'disabled'}>打标签</button><button id="clear-selected" class="ghost">清空选择</button></div>`:''}<div class="filter-tabs" aria-label="联系人筛选">${[['all','全部'],['due','待联系'],['paused','未开启周期提醒']].map(([k,t])=>`<button data-people-filter="${k}" class="${peopleFilter===k?'active':''}">${t}</button>`).join('')}</div><button class="ghost" id="clear-people-filters">清除筛选</button><div class="rating-guide"><span><b>X</b> ${d.settings.intervals.close} 天</span><span><b>Y</b> ${d.settings.intervals.regular} 天</span><span><b>Z</b> ${d.settings.intervals.light} 天</span><span>未评级 · 不做周期提醒</span><small>只提醒你留意，不必到期就联系</small></div><div class="people-list">${people.map(c=>`<div class="people-row rated-${c.value.rating||'none'}" data-person-id="${esc(c.id)}">${bulkMode?`<input class="person-checkbox" type="checkbox" data-select-person="${esc(c.id)}" aria-label="选择 ${esc(c.value.name)}" ${selectedPeople.has(c.id)?'checked':''}>`:''}<div class="avatar avatar-${avatarTone(c.id)}">${esc(Array.from(c.value.name)[0]||'')}</div><div class="people-info"><button class="person-name" data-detail="${esc(c.id)}">${esc(c.value.name)}</button><p>${esc(contactStatus(c))}</p>${(c.value.tags||[]).length?`<div class="people-tags">${c.value.tags.map(t=>`<button class="tag-chip ${tagClass(t)}" data-filter-tag="${esc(t)}">${esc(t)}</button>`).join('')}</div>`:''}${chatRecency(c.value)?`<p class="chat-recency">${esc(chatRecency(c.value))}</p>`:''}</div><div class="person-controls">${ratingSelect(c)}<div class="actions"><button class="secondary" data-tag-person="${esc(c.id)}">标签</button><button class="secondary" data-action="contact" data-id="${esc(c.id)}">记一次联系</button><button class="ghost delete-contact" data-delete-person="${esc(c.id)}" aria-label="删除联系人 ${esc(c.value.name)}">删除</button></div></div></div>`).join('')||'<div class="list-empty">没有匹配的人，试试调整筛选。</div>'}</div>`}`);
 if(peopleView==='graph'){
  $('#graph-hide-untagged').checked=hideUntagged;
  networkController=mountNetwork($('.constellation'),model,{viewKey:'main',onPerson:showPerson,onExpand:()=>{const expanded=document.body.classList.toggle('graph-expanded');const b=$('[data-network=expand]');b.setAttribute('aria-label',expanded?'退出展开':'展开关系图');b.title=expanded?'退出展开':'展开关系图';}});
 }
}

function renderSettings(d){const s=d.settings;$('#content').innerHTML=`<div class="settings-grid"><div><section class="panel"><h2>联系节奏</h2><form id="settings-form"><p>X / Y / Z 是你选择的提醒节奏；未评级不做周期提醒；已填写生日的人可独立开启生日提醒。</p><div class="three">${Object.entries(LABELS).map(([k,v])=>`<label>${v}<input aria-label="${v}间隔天数" type="number" name="${k}" min="1" max="730" required value="${s.intervals[k]}"><small>天提醒一次</small></label>`).join('')}</div><label>我现在关注的事情<input name="interests" value="${esc(s.interests.join('，'))}" placeholder="例如：摄影、园艺"><small>用逗号分开，帮助找到相关的新近况。</small></label><div class="two"><label>每天先展示几位<input name="digestLimit" type="number" min="1" max="20" value="${s.digestLimit}" required></label></div><details><summary>新近况与临时关注</summary><label class="check"><input name="autoBoost" type="checkbox" ${s.autoBoost?'checked':''}>新动态匹配兴趣时，提示相关近况</label><div class="two"><label>关注有效期（天）<input name="boostDays" type="number" min="1" max="365" value="${s.boostDays}" required></label><input name="boostInterval" type="hidden" value="${s.boostInterval}"></div><p>评级与联系周期由你决定，不随动态自动改变。</p></details><div class="actions"><button>保存设置</button><span id="settings-save-state" class="muted"></span></div></form></section></div><div><section class="panel"><h2>数据备份</h2><p>${cloud?'记录保存在你部署的共享数据库，可导出独立备份。':'记录保存在当前浏览器。更换浏览器或清理网站数据前，请先导出备份。'}</p><div class="actions"><button id="export" class="secondary">导出 JSON</button><button id="import" class="secondary">从备份恢复</button><input type="file" accept=".json,application/json" id="import-file" hidden></div></section></div></div>`;}
function tagClass(t){return {'圈子':'tag-circle','身份':'tag-role','领域':'tag-field','自定义':'tag-custom'}[tagGroup(t)];}
function libraryChange(library,removed=[]){const d=data(),tags=uniqueTags([...tagLibrary(d.settings,d.contacts).filter(t=>!removed.includes(t)),...library]);return JSON.stringify(tags)===JSON.stringify(d.settings.tagLibrary??STARTER_TAGS)?[]:[{kind:'settings',id:'main',value:{...d.settings,tagLibrary:tags}}];}
function tagChoices(library,selected,scope){return ['圈子','身份','领域','自定义'].map(group=>{const tags=library.filter(t=>tagGroup(t)===group);return tags.length?`<div class="tag-group"><p>${group}</p><div class="tag-options">${tags.map(t=>`<button type="button" class="tag-chip ${tagClass(t)} ${selected.has(t)?'is-selected':''}" data-pick-tag="${esc(t)}" data-scope="${scope}" aria-pressed="${selected.has(t)}">${selected.has(t)?'✓ ':''}${esc(t)}</button>`).join('')}</div></div>`:'';}).join('');}
function renderEditorTags(){$('#editor-tag-choices').innerHTML=tagChoices(editorLibrary,editorTags,'editor');}
function renderTagChoices(){const s=tagSession,d=data();$('#tag-choices').innerHTML=s.mode==='library'?s.library.map(t=>{const n=d.contacts.filter(c=>(c.value.tags||[]).includes(t)).length;return `<div class="library-row"><span class="tag-chip ${tagClass(t)}">${esc(t)}</span><small>${n} 人</small>${s.deleteCandidate===t?`<span class="tag-delete-confirm"><small>同时从 ${n} 人移除？</small><button type="button" class="secondary" data-confirm-remove-library="${esc(t)}">确认删除</button><button type="button" class="ghost" data-cancel-remove-library="1">取消</button></span>`:`<button type="button" class="ghost" data-remove-library="${esc(t)}" aria-label="删除标签 ${esc(t)}">删除</button>`}</div>`;}).join('')||'<p class="muted">还没有标签，先建立一个。</p>':tagChoices(s.library,s.selected,'dialog');}
function openTags(mode,ids=[]){const v=mode==='person'?row('contact',ids[0])?.value:null;if(mode==='person'&&!v)return;tagSession={mode,ids,original:new Set(v?.tags||[]),selected:new Set(v?.tags||[]),library:tagLibrary(data().settings,data().contacts),returnDetail:$('#person-detail').open?ids[0]:null};tagSession.initialLibrary=[...tagSession.library];if($('#person-detail').open)$('#person-detail').close();$('#tag-title').textContent=mode==='library'?'标签管理':mode==='batch'?`给 ${ids.length} 人打标签`:'编辑标签';$('#tag-description').textContent=mode==='library'?'删除标签会同时从相关联系人移除；保存后生效，可撤销。':mode==='batch'?'只调整选中的标签，其他标签保持原样。':v.name;$('#tag-batch-options').hidden=mode!=='batch';$('#tag-operation').value='add';$('#tag-new-name').value='';$('#tag-error').textContent='';renderTagChoices();$('#tag-dialog').showModal();}
function createTag(scope){const input=$(scope==='editor'?'#editor-new-tag':'#tag-new-name'),tag=cleanTag(input.value),library=scope==='editor'?editorLibrary:tagSession.library,set=scope==='editor'?editorTags:tagSession.selected;if(!library.includes(tag))library.push(tag);if(scope==='editor'||tagSession.mode!=='library')set.add(tag);input.value='';$(scope==='editor'?'#person-error':'#tag-error').textContent='';scope==='editor'?renderEditorTags():renderTagChoices();input.focus();}
$('#tag-form').onsubmit=async e=>{e.preventDefault();const b=$('#save-tags');b.disabled=true;try{const s=tagSession;if($('#tag-new-name').value.trim())createTag('dialog');let changes=[];if(s.mode==='person')changes=planTags(localRows(),s.ids,[...s.selected].filter(t=>!s.original.has(t)),[...s.original].filter(t=>!s.selected.has(t)));if(s.mode==='batch'){if(!s.selected.size)throw Error('请先选择要添加或移除的标签。');changes=planTags(localRows(),s.ids,$('#tag-operation').value==='add'?[...s.selected]:[],$('#tag-operation').value==='remove'?[...s.selected]:[]);}const removed=s.initialLibrary.filter(t=>!s.library.includes(t));const allChanges=s.mode==='library'?planLibraryEdit(localRows(),data().settings,s.library,removed):[...libraryChange(uniqueTags([...s.library,...data().contacts.flatMap(c=>c.value.tags||[])])),...changes];if(allChanges.length)await saveMany(allChanges,true);if(s.mode==='batch')selectedPeople.clear();if(s.mode==='library'){if(removed.includes(tagFilter))tagFilter='';if(removed.includes(graphTag))graphTag='';for(const scope of Object.values(graphScopes))if(removed.includes(scope.tag))scope.tag='';}$('#tag-dialog').close();render();message(s.mode==='library'?'标签库已保存。':changes.length?`已更新 ${changes.length} 位联系人的标签。`:'标签没有变化。');if(s.returnDetail)showPerson(s.returnDetail);}catch(err){$('#tag-error').textContent=err.message;}finally{b.disabled=false;}};
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&['editor-new-tag','tag-new-name'].includes(e.target.id)){e.preventDefault();try{createTag(e.target.id==='editor-new-tag'?'editor':'dialog');}catch(err){$(e.target.id==='editor-new-tag'?'#person-error':'#tag-error').textContent=err.message;}}});
function updateTierHint(){const f=$('#person-form');const r=f.elements.rating.value;$('#tier-hint').textContent=RATING_TIERS[r]?`每 ${data().settings.intervals[RATING_TIERS[r]]} 天提醒一次，可在下面单独调整。`:'由你选择评级后开启周期提醒，生日提醒不受影响。';$('#leap-label').hidden=f.elements.calendar.value!=='lunar';}
function edit(id){if($('#person-detail').open)$('#person-detail').close();const c=id?row('contact',id)?.value:{tier:'regular'},f=$('#person-form');f.reset();for(const k of ['name','interval','lastContact','nextReview','lastSummary','relationship','background'])f.elements[k].value=c?.[k]||'';f.elements.rating.value=c?.rating||'';f.elements.id.value=id||'';f.elements.lastContact.max=day();$('#editor-new-tag').value='';editorTags=new Set(c.tags||[]);editorLibrary=tagLibrary(data().settings,data().contacts);renderEditorTags();f.elements.paused.checked=!!c.paused;f.elements.birthdayReminder.checked=c.birthdayReminder!==false;if(c.birthday){f.elements.calendar.value=c.birthday.calendar;f.elements.month.value=c.birthday.month;f.elements.birthdayDay.value=c.birthday.day;f.elements.leap.checked=!!c.birthday.leap;}$('#editor-title').textContent=id?'编辑联系人':'新增联系人';$('#profile-fields').open=false;$('#reminder-fields').open=false;$('#person-error').textContent='';updateTierHint();$('#editor').showModal();f.elements.name.focus();}
function showPerson(id,focus=true){
 const c=data().contacts.find(x=>x.id===id);if(!c){$('#person-detail').close();return;}const v=c.value,recency=chatRecency(v);
 $('#detail-content').innerHTML=`<div class="dialog-head"><div><h2>${esc(v.name)}</h2><p class="muted">${esc(contactStatus(c))}</p></div><button id="close-detail" class="icon-button" aria-label="关闭联系人详情">×</button></div><div class="dialog-body">
 <div class="detail-rating">${ratingSelect(c)}</div>${!v.lastContact?`<div class="baseline-note"><span>缺少最近联系日期</span><button class="secondary" data-baseline="${esc(id)}">补日期</button></div>`:''}<div class="detail-tags">${(v.tags||[]).map(t=>`<span class="tag-chip ${tagClass(t)}">${esc(t)}</span>`).join('')}<button class="secondary" data-tag-person="${esc(id)}">编辑标签</button></div>
 ${recency||v.lastSummary?`<div class="detail-section"><h3>${esc(recency||'最近交流')}</h3>${v.lastSummary?`<p>${esc(v.lastSummary)}</p>`:''}</div>`:''}
 ${v.lastAttempt?`<div class="detail-section"><h3>最近发出消息 · ${esc(v.lastAttempt)}</h3>${v.notes?`<p>${esc(v.notes)}</p>`:''}</div>`:''}
 ${v.relationship?`<div class="detail-section"><h3>共同经历</h3><p>${esc(v.relationship)}</p></div>`:''}
 ${v.background?`<div class="detail-section"><h3>背景</h3><p>${esc(v.background)}</p></div>`:''}
 <div class="detail-section"><div class="birthday-entry-heading"><h3>生日</h3><button class="secondary" data-birthday="${esc(id)}">${v.birthday?'修改生日':'添加生日'}</button></div>${v.birthday?`<p>${v.birthday.calendar==='lunar'?'农历':'公历'} ${v.birthday.leap&&v.birthday.calendar==='lunar'?'闰':''}${v.birthday.month}月${v.birthday.day}日 · ${c.birthdayEnabled?'提醒已开启（提前一天和当天）':'提醒已关闭'}</p>`:'<p class="muted">尚未填写</p>'}</div>
 ${favorPersonEntry(id,favorSummaries(localRows()).get(id))}${timelineMarkup(c)}<details class="detail-section topic-details"><summary>看看可以聊什么</summary>${c.topics.map(topic).join('')}</details></div><div class="dialog-footer detail-actions"><button class="delete-contact secondary" data-delete-person="${esc(id)}">删除联系人</button><button class="secondary" data-edit="${esc(id)}">编辑资料</button><button data-action="contact" data-id="${esc(id)}">记一次联系</button></div>`;
 const detail=$('#person-detail'),drawer=page==='people'&&peopleView==='graph';detail.dataset.contactId=id;detail.classList.toggle('graph-drawer',drawer);detail.setAttribute('aria-label','联系人详情');if(!detail.open){drawer?detail.show():detail.showModal();}if(focus)$('#close-detail').focus({preventScroll:true});
}
function birthdayOptions(selected=''){
 const query=$('#birthday-search').value.trim().toLocaleLowerCase(),contacts=data().contacts.filter(c=>c.value.name.toLocaleLowerCase().includes(query)).sort((a,b)=>a.value.name.localeCompare(b.value.name,'zh-CN'));
 $('#birthday-person').innerHTML='<option value="">选择联系人</option>'+contacts.map(c=>`<option value="${esc(c.id)}">${esc(c.value.name)}</option>`).join('');
 $('#birthday-person').value=contacts.some(c=>c.id===selected)?selected:'';
}
function loadBirthday(){const v=row('contact',$('#birthday-person').value)?.value,b=v?.birthday;$('#birthday-calendar').value=b?.calendar||'solar';$('#birthday-month').value=b?.month||'';$('#birthday-day').value=b?.day||'';$('#birthday-leap').checked=!!b?.leap;$('#birthday-notify').checked=v?.birthdayReminder!==false;$('#birthday-leap-label').hidden=b?.calendar!=='lunar';$('#birthday-error').textContent='';}
function openBirthday(id=''){
 if($('#person-detail').open)$('#person-detail').close();
 $('#birthday-search').value='';birthdayOptions(id);loadBirthday();$('#birthday-dialog').showModal();
 $(id?'#birthday-month':'#birthday-search').focus();
}
$('#birthday-search').addEventListener('input',()=>{const old=$('#birthday-person').value;birthdayOptions(old);if($('#birthday-person').value!==old)loadBirthday();});
$('#birthday-person').addEventListener('change',loadBirthday);
$('#birthday-calendar').addEventListener('change',()=>{$('#birthday-leap-label').hidden=$('#birthday-calendar').value!=='lunar';});
$('#birthday-form').onsubmit=async e=>{e.preventDefault();const button=$('#birthday-save');button.disabled=true;try{
 const id=$('#birthday-person').value,c=row('contact',id);if(!c||c.deleted)throw Error('请先选择联系人。');
 const birthday={calendar:$('#birthday-calendar').value,month:Number($('#birthday-month').value),day:Number($('#birthday-day').value),leap:$('#birthday-calendar').value==='lunar'&&$('#birthday-leap').checked};
 const value={...c.value,birthday,birthdayReminder:$('#birthday-notify').checked};validate('contact',value);await save('contact',id,value);$('#birthday-dialog').close();render();message('生日已保存。');
 }catch(err){$('#birthday-error').textContent=err.message;}finally{button.disabled=false;}};
function openAction(type,id){if($('#person-detail').open)$('#person-detail').close();action={type,id};const c=row('contact',id);$('#action-title').textContent=type==='snooze'?'稍后提醒':'记录联系';$('#action-desc').textContent=c?.value.name||'';$('#action-text').value='';$('#interaction-date').value=day();$('#interaction-date').max=day();$('#interaction-date').required=type!=='snooze';$('#action-error').textContent='';$('#contact-options').hidden=type==='snooze';$('#snooze-options').hidden=type!=='snooze';$('#action-kind').value=type==='attempt'?'attempt':'contact';$('#action-date').min=plus(day(),1);$('#action-date').value=plus(day(),7);$('#action-submit').textContent=type==='snooze'?'确定提醒日期':'保存记录';document.querySelectorAll('[data-delay]').forEach(b=>b.classList.toggle('selected',b.dataset.delay==='7'));$('#action-dialog').showModal();if(type!=='snooze')$('#action-text').focus();}
async function performAction(options){const changes=planAction(localRows(),options);if(!changes.length){message('这次提醒已更新，请刷新查看。');return;}await saveMany(changes,true);message(options.type==='contact'?'已记下这次交流':options.type==='attempt'?'已记录发出消息，等待回复':options.type==='snooze'?`已推迟到 ${fmt(options.until)}`:'已跳过这次提醒');}
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;try{
 if(b.dataset.favor){if(b.disabled)return;b.disabled=true;try{await favorUI.handle(b);refreshFavorViews();}finally{b.disabled=false;}return;}
 if(b.dataset.graphMode){const next=b.dataset.graphMode;if(next!==graphMode&&['favors','rating'].includes(next)){persistGraphPrefs();graphMode=next;loadGraphScope();render();}return;}
 if(b.dataset.peopleView){if($('#person-detail').classList.contains('graph-drawer'))$('#person-detail').close();peopleView=b.dataset.peopleView;localStorage.setItem(preferenceKey('view'),peopleView);bulkMode=false;selectedPeople.clear();graphPage=0;render();}
 if(b.dataset.locatePerson){networkController?.locate('person:'+b.dataset.locatePerson);showPerson(b.dataset.locatePerson);}
 if(b.id==='graph-rated-only'){graphRatings=['X','Y','Z'];render();}
 if(b.id==='clear-people-filters'){if(peopleView==='graph'){graphRatings=['X','Y','Z','none'];graphTag=graphQuery='';graphOnlyMatches=hideUntagged=false;}else{tagFilter=filter=ratingFilter='';peopleFilter='all';}render();}
 if(b.id==='graph-all-ratings'){graphRatings=['X','Y','Z','none'];render();}
 if(b.id==='graph-home'){tagFilter='';filter='';graphPage=0;render();}
 if(b.dataset.graphPage){graphPage+=Number(b.dataset.graphPage);render();}
 if(b.dataset.page){if($('#person-detail').classList.contains('graph-drawer'))$('#person-detail').close();if(settingsDirty&&!confirm('设置还没有保存，确定离开吗？'))return;settingsDirty=false;page=b.dataset.page;render();}
 if(b.dataset.addBirthday||b.dataset.birthday)openBirthday(b.dataset.birthday||'');
 if(['birthday-close','birthday-cancel'].includes(b.id)){$('#birthday-dialog').close();render();}
 if(b.dataset.specialDay)openSpecialDay(b.dataset.specialDay);
 if(b.id==='close-special-day')$('#special-day-dialog').close();
 if(b.dataset.holidayPeople||b.id==='special-day-people'){$('#special-day-dialog').close();page='people';peopleView='list';peopleFilter='all';ratingFilter='';filter='';tagFilter=b.dataset.holidayKey==='teachers-day'?'老师':'';bulkMode=false;selectedPeople.clear();render();}
 if(b.dataset.openTeachers){page='people';peopleView='list';peopleFilter='all';ratingFilter='';filter='';tagFilter='老师';bulkMode=false;selectedPeople.clear();render();}
 if(b.dataset.dismissHoliday){const changes=dismissHoliday(localRows(),b.dataset.dismissHoliday);if(changes.length){await saveMany(changes,true);message('本次节日提醒已处理。');}}
 if(b.id==='manage-tags')openTags('library');
 if(b.id==='toggle-bulk'){bulkMode=!bulkMode;if(!bulkMode)selectedPeople.clear();render();}
 if(b.id==='clear-selected'){selectedPeople.clear();render();}
 if(b.id==='bulk-tags')openTags('batch',[...selectedPeople]);
 if(b.dataset.tagPerson)openTags('person',[b.dataset.tagPerson]);
 if(b.dataset.filterTag){tagFilter=b.dataset.filterTag;graphPage=0;render();}
 if(b.dataset.pickTag!==undefined){const set=b.dataset.scope==='editor'?editorTags:tagSession.selected;set.has(b.dataset.pickTag)?set.delete(b.dataset.pickTag):set.add(b.dataset.pickTag);b.dataset.scope==='editor'?renderEditorTags():renderTagChoices();}
 if(b.dataset.createTag){try{createTag(b.dataset.createTag);}catch(err){$(b.dataset.createTag==='editor'?'#person-error':'#tag-error').textContent=err.message;}}
 if(b.dataset.removeLibrary){tagSession.deleteCandidate=b.dataset.removeLibrary;renderTagChoices();}
 if(b.dataset.cancelRemoveLibrary){tagSession.deleteCandidate=null;renderTagChoices();}
 if(b.dataset.confirmRemoveLibrary){tagSession.library=tagSession.library.filter(t=>t!==b.dataset.confirmRemoveLibrary);tagSession.deleteCandidate=null;renderTagChoices();}
 if(b.id==='close-tags'||b.id==='cancel-tags')$('#tag-dialog').close();
 if(b.dataset.baseline){const c=row('contact',b.dataset.baseline);$('#baseline-form').dataset.id=c.id;$('#baseline-name').textContent=c.value.name;$('#baseline-date').value=c.value.lastContact||'';$('#baseline-date').max=day();$('#baseline-error').textContent='';$('#baseline-dialog').showModal();$('#baseline-date').focus();}
 if(b.dataset.deletePerson){const c=row('contact',b.dataset.deletePerson);if(!c||c.deleted)return;$('#delete-person-form').dataset.id=c.id;$('#delete-person-name').textContent=c.value.name;$('#delete-person-error').textContent='';$('#delete-person-dialog').showModal();$('#delete-person-cancel').focus();}
 if(b.id==='delete-person-cancel')$('#delete-person-dialog').close();
 if(b.id==='open-trash')openTrash();
 if(b.id==='close-trash')$('#trash-dialog').close();
 if(b.dataset.restorePerson){b.disabled=true;try{const c=row('contact',b.dataset.restorePerson);if(c?.deleted&&c.value?.name){const {deletedAt,...value}=c.value;await saveMany([{kind:'contact',id:c.id,value}],true);openTrash();message('已恢复「'+value.name+'」，资料和交流记录已保留。');}}finally{b.disabled=false;}}
 if(b.id==='baseline-cancel')$('#baseline-dialog').close();
 if(b.dataset.new)edit();if(b.dataset.edit)edit(b.dataset.edit);if(b.dataset.detail)showPerson(b.dataset.detail);
 if(b.dataset.todayFilter){todayFilter=b.dataset.todayFilter;showAll=false;render();}if(b.dataset.peopleFilter){peopleFilter=b.dataset.peopleFilter;render();}if(b.id==='show-all'){showAll=true;render();}
 if(b.dataset.action){if(b.dataset.action==='skip')await performAction({type:'skip',id:b.dataset.id});else openAction(b.dataset.action,b.dataset.id);}
 if(b.dataset.delay){$('#action-date').value=plus(day(),Number(b.dataset.delay));document.querySelectorAll('[data-delay]').forEach(x=>x.classList.toggle('selected',x===b));}
 if(b.id==='undo')await undoLast();if(b.id==='dismiss-message')$('#message').hidden=true;
 if(b.id==='sync'||b.id==='graph-sync'){await reloadBook();message(cloud?'已读取共享资料。':'已读取本机资料。');}if(['close-editor','cancel-editor'].includes(b.id)){$('#editor').close();render();}if(b.id==='action-cancel'){$('#action-dialog').close();render();}if(b.id==='close-detail'){$('#person-detail').close();render();}
 if(b.id==='import')$('#import-file').click();
 if(b.id==='export'){const content={format:'relationship-notebook',version:1,rows:(await transaction()).rows},blob=new Blob([JSON.stringify(content,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`联系簿-${day()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 }catch(err){message(err.message);if(!$('#pair').hidden)$('#pair-info').textContent=err.message;}});
function queueSearch(input){if(peopleView==='graph')graphQuery=input.value;else filter=input.value;graphPage=0;clearTimeout(searchTimer);searchTimer=setTimeout(()=>{if(!searchComposing&&page==='people')render();},160);}
document.addEventListener('compositionstart',e=>{if(e.target.id==='search'){searchComposing=true;clearTimeout(searchTimer);}});
document.addEventListener('compositionend',e=>{if(e.target.id==='search'){searchComposing=false;queueSearch(e.target);}});
document.addEventListener('input',e=>{if(e.target.id==='search'){if(e.isComposing||searchComposing)return;queueSearch(e.target);}if(e.target.closest('#settings-form')){settingsDirty=true;$('#settings-save-state').textContent='有未保存的修改';}});
document.addEventListener('change',async e=>{
 if(e.target.dataset.graphRating){const k=e.target.dataset.graphRating;graphRatings=e.target.checked?[...graphRatings,k]:graphRatings.filter(r=>r!==k);graphRatings.sort();render();document.querySelector(`[data-graph-rating="${k}"]`)?.focus();return;}
 if(e.target.dataset.rating){const id=e.target.dataset.rating,c=row('contact',id);try{await saveMany([{kind:'contact',id,value:rateContact(c.value,e.target.value)}],true);if($('#person-detail').open)showPerson(id,false);message('评级已保存，可撤销。');}catch(err){message(err.message);render();}return;}
 if(e.target.id==='graph-only-matches'){graphOnlyMatches=e.target.checked;render();return;}
 if(e.target.id==='graph-hide-untagged'){hideUntagged=e.target.checked;render();return;}
 if(e.target.id==='rating-filter'){ratingFilter=e.target.value;graphPage=0;render();}
 if(e.target.name==='rating'&&e.target.closest('#person-form')){const f=$('#person-form');f.elements.paused.checked=!RATING_TIERS[e.target.value];f.elements.interval.value='';f.elements.nextReview.value='';}

 if(e.target.id==='tag-filter'){if(peopleView==='graph')graphTag=e.target.value;else tagFilter=e.target.value;graphPage=0;render();}
 if(e.target.dataset.selectPerson){e.target.checked?selectedPeople.add(e.target.dataset.selectPerson):selectedPeople.delete(e.target.dataset.selectPerson);render();}
 if(e.target.id==='select-visible'){document.querySelectorAll('[data-select-person]').forEach(x=>e.target.checked?selectedPeople.add(x.dataset.selectPerson):selectedPeople.delete(x.dataset.selectPerson));render();}
 if(e.target.closest('#settings-form')){settingsDirty=true;$('#settings-save-state').textContent='有未保存的修改';}if(e.target.closest('#person-form'))updateTierHint();if(e.target.id==='action-date')document.querySelectorAll('[data-delay]').forEach(b=>b.classList.toggle('selected',plus(day(),Number(b.dataset.delay))===e.target.value));});
$('#person-form').onsubmit=async e=>{e.preventDefault();try{if($('#editor-new-tag').value.trim())createTag('editor');const f=e.target,id=f.elements.id.value||crypto.randomUUID(),old=row('contact',id)?.value||{},get=n=>f.elements[n].value;if(Boolean(get('month'))!==Boolean(get('birthdayDay')))throw Error('生日请同时填写月份和日期，或都留空。');const v={...(get('rating')!==(old.rating||'')?rateContact(old,get('rating')):old),rating:get('rating')||null,name:get('name').trim(),tier:RATING_TIERS[get('rating')]||old.tier||'regular',interval:get('interval')?Number(get('interval')):null,lastContact:get('lastContact')||null,nextReview:get('nextReview')||null,lastSummary:get('lastSummary'),relationship:get('relationship'),background:get('background'),tags:[...editorTags],paused:!RATING_TIERS[get('rating')]||f.elements.paused.checked,createdDay:old.createdDay||day(),birthdayReminder:f.elements.birthdayReminder.checked,birthday:get('month')&&get('birthdayDay')?{calendar:get('calendar'),month:Number(get('month')),day:Number(get('birthdayDay')),leap:get('calendar')==='lunar'&&f.elements.leap.checked}:null};validate('contact',v);await saveMany([...libraryChange(editorLibrary),{kind:'contact',id,value:v}]);$('#editor').close();render();message('联系人已保存。');}catch(err){$('#person-error').textContent=err.message;}};
document.addEventListener('submit',async e=>{if(e.target.id!=='settings-form')return;e.preventDefault();try{const f=e.target,get=n=>f.elements[n].value,s={...data().settings,intervals:Object.fromEntries(Object.keys(LABELS).map(k=>[k,Number(get(k))])),interests:get('interests').split(/[,，]/).map(x=>x.trim()).filter(Boolean),autoBoost:f.elements.autoBoost.checked,...Object.fromEntries(['boostDays','boostInterval','digestLimit'].map(k=>[k,Number(get(k))]))};await save('settings','main',s);settingsDirty=false;render();message('设置已保存。');}catch(err){message(err.message);}});
$('#action-form').onsubmit=async e=>{e.preventDefault();const submit=$('#action-submit');submit.disabled=true;try{await performAction({...action,type:action.type==='snooze'?'snooze':$('#action-kind').value,summary:$('#action-text').value.trim(),date:$('#interaction-date').value,until:$('#action-date').value});$('#action-dialog').close();render();}catch(err){$('#action-error').textContent=err.message;}finally{submit.disabled=false;}};
$('#delete-person-form').onsubmit=async e=>{e.preventDefault();const button=$('#delete-person-confirm');button.disabled=true;try{const id=e.target.dataset.id,c=row('contact',id);if(!c||c.deleted)throw Error('这位联系人已删除。');await saveMany([{kind:'contact',id,value:{...c.value,deletedAt:new Date().toISOString()},deleted:true}],true);selectedPeople.delete(id);$('#person-detail').close();$('#delete-person-dialog').close();render();message(`已删除「${c.value.name}」。可点击撤销恢复。`);}catch(err){$('#delete-person-error').textContent=err.message;}finally{button.disabled=false;}};
$('#baseline-form').onsubmit=async e=>{e.preventDefault();const b=$('#baseline-save');b.disabled=true;try{const id=e.target.dataset.id,c=row('contact',id),date=$('#baseline-date').value;if(!date||date>day())throw Error('请选择不晚于今天的实际交流日期。');await saveMany([{kind:'contact',id,value:{...c.value,lastContact:date}}],true);$('#baseline-dialog').close();render();message('最近联系日期已保存，提醒已重新计算。');}catch(err){$('#baseline-error').textContent=err.message;}finally{b.disabled=false;}};
for(const dialog of document.querySelectorAll('dialog'))dialog.addEventListener('close',()=>{
 if(dialog.id==='favor-editor'||dialog.id==='favor-history')refreshFavorViews();
 render();
});
document.addEventListener('click',e=>{for(const menu of document.querySelectorAll('.more-menu[open]'))if(!menu.contains(e.target))menu.open=false;});
document.addEventListener('change',async e=>{
 if(e.target.id!=='import-file')return;
 const file=e.target.files[0];e.target.value='';if(!file)return;
 const revision=state.revision;
 try{
  if(file.size>48*1024*1024)throw Error('请选择 48 MB 以内的备份');
  const rows=readBackup(JSON.parse(await file.text()));
  if(!confirm('用备份中的 '+rows.filter(r=>r.kind==='contact'&&!r.deleted).length+' 位联系人及相关记录替换当前资料？'))return;
  state=await transaction(book=>{
   if(book.revision!==revision)throw Error('当前资料已改变，请重新选择备份');
   return {rows};
  });undoBatch=null;selectedPeople.clear();settingsDirty=false;render();message('备份已恢复。');
 }catch(err){message(err.message);}
});
if(cloud){$('#sync-status').textContent='共享资料';$('#sync').title='刷新共享资料';}
if(demo)document.querySelector('.brand span:last-child').textContent='联系簿 · 演示';
render();
onChange(()=>reloadBook().catch(e=>message(e.message)));
window.addEventListener('focus',()=>reloadBook().catch(e=>message(e.message)));
window.addEventListener('beforeunload',e=>{if(settingsDirty){e.preventDefault();e.returnValue='';}});

document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#person-detail').open&&$('#person-detail').classList.contains('graph-drawer')&&!document.querySelector('dialog:modal')){$('#person-detail').close();return;}if(e.key==='Escape'&&document.body.classList.contains('graph-expanded')&&!document.querySelector('dialog[open]')){document.body.classList.remove('graph-expanded');const b=$('[data-network=expand]');if(b){b.setAttribute('aria-label','展开关系图');b.title='展开关系图';}}});
