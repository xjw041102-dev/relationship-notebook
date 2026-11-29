import {day, favorSummaries} from './core.js';

const categories = {meal:'请客', redPacket:'红包', other:'其他'};
const currency = new Intl.NumberFormat('zh-CN',{style:'currency',currency:'CNY',minimumFractionDigits:0,maximumFractionDigits:2});
const money = cents => cents == null ? '金额待补' : currency.format(Math.abs(cents)/100);
const total = (cents,missing) => missing ? (cents?'已知 '+money(cents)+' · ':'')+missing+' 笔金额待补' : '共 '+money(cents);
const esc = text => String(text ?? '').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const balance = s => s.differenceCents == null ? '金额待补' : s.differenceCents ? (s.differenceCents>0?'对方多给 ':'我多给 ')+money(s.differenceCents) : '金额持平';
const counts = s => `我给 ${s.givenTotalCount} 次 · 对方给 ${s.receivedTotalCount} 次`;
const turnStatus = s => s.turnBalance ? (s.turnBalance>0?'我待回 ':'对方待回 ')+Math.abs(s.turnBalance)+' 次' : !s.entries.length?'暂无往来':s.givenTotalCount===s.receivedTotalCount?'有来有回':'已作结';
const needsReview = s => !!(s.turnBalance || s.followUp);
const attr = (action, id='') => `type="button" data-favor="${action}" data-favor-id="${esc(id)}"`;
const nextMonth = date => new Date(Date.UTC(Number(date.slice(0,4)),Number(date.slice(5,7)),1)).toISOString().slice(0,10);

export function favorPanel(rows) {
  const summaries = [...favorSummaries(rows).values()];
  const open = summaries.filter(needsReview).sort((a,b)=>Number(b.followUp)-Number(a.followUp)||b.turnAgeDays-a.turnAgeDays||a.name.localeCompare(b.name,'zh'));
  const settled = summaries.filter(s=>!needsReview(s)).sort((a,b)=>b.entries[0].value.date.localeCompare(a.entries[0].value.date));
  const item = s => `<div class="favor-row"><div><button class="person-name" ${attr('history',s.contactId)}>${esc(s.name)}</button>
    <div class="muted">${counts(s)} · ${balance(s)}</div></div>
    <div class="favor-row-end"><strong>${turnStatus(s)}${s.followUp?' · 特别跟进':''}</strong>
    <button class="secondary" ${attr('history',s.contactId)}>看明细</button></div></div>`;
  return `<section class="panel favor-panel"><div class="section-title"><h2>人情往来</h2><button ${attr('new')}>＋ 记人情</button></div>
    <div class="favor-totals"><span>我待回 <b>${open.reduce((n,s)=>n+Math.max(0,s.turnBalance),0)} 次</b></span>
    <span>对方待回 <b>${open.reduce((n,s)=>n+Math.max(0,-s.turnBalance),0)} 次</b></span></div>
    <h3>待留意 · ${open.length} 人</h3>${open.map(item).join('')||'<p class="muted">目前没有需要跟进的人情。</p>'}
    ${settled.length?`<details><summary>无需提醒 · ${settled.length} 人</summary>${settled.map(item).join('')}</details>`:''}</section>`;
}

export function favorPersonEntry(id,s) {
  return `<section class="detail-section"><div class="birthday-entry-heading"><h3>人情往来</h3><button class="secondary" ${attr('new',id)}>记人情</button></div>
    ${s?`<button class="person-name" ${attr('history',id)}>${turnStatus(s)} · 查看 ${s.entries.length} 笔往来 ›</button>`:'<p class="muted">暂无记录</p>'}</section>`;
}

function pairedLedger(s){
  const entries = new Map(s.entries.map(e=>[e.id,e]));
  const seen = new Set();
  const cell = (e, side) => {
    if(!e)return `<div class="favor-cell favor-cell-empty" aria-label="${side}暂无对应记录">—</div>`;
    const v=e.value;
    return `<div class="favor-cell"><div><b>${money(v.amountCents)}</b> · ${categories[v.category]}</div>
      <time datetime="${esc(v.date)}">${esc(v.date)}</time>${v.note?`<p>${esc(v.note)}</p>`:''}
      ${e.turnWaived?'<small>这次已作结</small>':''}
      <div class="favor-cell-actions">${v.settlement && v.amountCents==null?`<button class="ghost" ${attr('edit',e.id)}>补金额</button>`:''}${v.settlement?`<button class="ghost" ${attr('reopen',e.id)}>撤销作结</button>`:`<button class="ghost" ${attr('edit',e.id)}>编辑</button>`}
        ${e.turnOpen?`<button class="ghost" ${attr('settle',e.id)}>这次不用回</button>`:''}</div></div>`;
  };
  const lines=[];
  for(const e of s.entries){
    if(seen.has(e.id))continue;
    const other=entries.get(e.turnPairedId);
    seen.add(e.id); if(other)seen.add(other.id);
    const [received,given]=e.value.direction==='received'?[e,other]:[other,e];
    lines.push(`<div class="favor-pair">${cell(received,'对方给我')}${cell(given,'我给对方')}</div>`);
  }
  return `<section class="favor-ledger" aria-label="双向往来明细"><div class="favor-pair favor-ledger-head">
    <div>对方给我 <strong>${s.receivedTotalCount} 次</strong><small>${total(s.receivedTotalCents,s.receivedMissing)}</small></div>
    <div>我给对方 <strong>${s.givenTotalCount} 次</strong><small>${total(s.givenTotalCents,s.givenMissing)}</small></div></div>${lines.join('')}</section>`;
}

export function bindFavors({getRows, getContacts, row, saveMany, render, message}) {
  const history=document.querySelector('#favor-history'), editor=document.querySelector('#favor-editor');
  const getSummary = id => favorSummaries(getRows()).get(id);
  let editing=null,historyId='';
  const findPerson = id => getContacts().find(c=>c.id===id);
  const openDialog = d => {if(!d.open)d.showModal();};

  function openHistory(id) {
    const contact=findPerson(id);
    if(!contact){history.close();return;}
    const s=getSummary(id);
    historyId=id;
    const snoozed=s?.snoozedUntil>day();
    history.innerHTML=`<div class="dialog-head"><div><h2 id="favor-history-title">${esc(contact.value.name)} · 人情往来</h2>
      <p>${s?turnStatus(s)+' · '+balance(s):'暂无往来'}</p></div><button class="icon-button" aria-label="关闭往来明细" ${attr('close-history')}>×</button></div>
      <div class="dialog-body">${s?`${pairedLedger(s)}
        <div class="favor-remind-controls"><button class="secondary" ${attr('follow',id)} aria-pressed="${s.followUp}">${s.followUp?'取消特别跟进':'标记特别跟进'}</button>
        ${needsReview(s)?`<button class="ghost" ${attr(snoozed?'resume':'snooze',id)}>${snoozed?'恢复本月提醒':'下月再看'}</button>`:''}
        <small>${needsReview(s)?snoozed?'已推迟至 '+esc(s.snoozedUntil):'已纳入月提醒':'无需月提醒'}</small></div>`:'<p>暂无记录</p>'}</div>
        <div class="dialog-footer"><button class="${s?.turnBalance?'secondary':''}" ${attr('new',id)}>记人情</button>
        ${s?.turnBalance?`<button ${attr('return',id)}>${s.turnBalance>0?'记一次回礼':'记对方回礼'}</button>`:''}</div>`;
    openDialog(history);
  }

  function fillOptions(search, selected) {
    const select=editor.querySelector('[name=contactId]');
    const needle=search.trim().toLocaleLowerCase();
    const matches=getContacts().filter(c=>c.value.name.toLocaleLowerCase().includes(needle)).sort((a,b)=>a.value.name.localeCompare(b.value.name,'zh'));
    select.replaceChildren(new Option(matches.length?'选择联系人':'没有匹配的人',''));
    for(const c of matches)select.add(new Option(c.value.name+(c.value.tags?.length?' · '+c.value.tags.slice(0,2).join('、'):''),c.id));
    if(selected&&matches.some(c=>c.id===selected))select.value=selected;
    else if(needle&&matches.length===1)select.value=matches[0].id;
  }

  function openEditor(id,record=null,repay=false){
    const s=id&&getSummary(id), v=record?.value||{};
    const locked=!!id&&!record;
    const person=findPerson(id);
    if(id&&!person){message('找不到这位联系人');return;}
    editing={recordId:record?.id,version:record?.version,lockedId:locked?id:null};
    const direction=v.direction||(repay&&s?.turnBalance>0?'given':'received');
    const candidates=repay&&s?s.entries.filter(e=>e.turnOpen&&e.value.direction!==direction).reverse():[];
    editor.innerHTML=`<form id="favor-form"><div class="dialog-head"><div><h2 id="favor-title">${record?'编辑往来':repay?'记录回礼':'记人情'}</h2>${locked?`<p class="muted">${esc(person.value.name)}</p>`:''}</div><button ${attr('close-editor')} aria-label="关闭人情编辑" class="icon-button">×</button></div>
      <div class="dialog-body">${locked?'':'<label>查找联系人<input type="search" name="query" autocomplete="off" placeholder="输入姓名"></label><label>联系人<select name="contactId" required></select></label>'}
      <div class="two"><label>方向<select name="direction"><option value="received">对方给我</option><option value="given">我给对方</option></select></label>
      <label>类型<select name="category"><option value="meal">请客</option><option value="redPacket">红包</option><option value="other">其他</option></select></label></div>
      ${candidates.length?`<label id="favor-pair-choice">对应哪次往来<select name="returnOf">${candidates.map(e=>`<option value="${esc(e.id)}">${esc(e.value.date)} · ${categories[e.value.category]} · ${money(e.value.amountCents)}${e.value.note?' · '+esc(e.value.note.slice(0,24)):''}</option>`).join('')}</select></label>`:''}
      <div class="two"><label><span id="favor-amount-label"></span><input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="选填"></label>
      <label>日期<input name="date" type="date" value="${esc(v.date||day())}" max="${day()}" required></label></div>
      <label>备注（选填）<textarea name="note" rows="2" maxlength="500">${esc(v.note||'')}</textarea></label>
      <p class="form-error" role="alert"></p></div><div class="dialog-footer"><button class="secondary" ${attr('close-editor')}>取消</button><button type="submit">保存往来</button></div></form>`;
    const fields=editor.querySelector('form').elements;
    if(!locked)fillOptions('',id);
    if(repay)fields.direction.disabled=true;
    fields.direction.value=direction;fields.category.value=v.category||(repay?'other':'meal');
    updateLabel();
    fields.amount.value=v.amountCents!=null?(v.amountCents/100).toString():'';
    openDialog(editor);
    if(!locked&&!record)fields.query.focus();else fields.amount.focus();
  }

  function updateLabel(){
    const meal=editor.querySelector('[name=category]').value==='meal';
    editor.querySelector('#favor-amount-label').textContent=meal?'人均约（元）':'金额（元）';
  }
  editor.addEventListener('change',e=>{if(e.target.name==='category')updateLabel();});
  editor.addEventListener('input',e=>{if(e.target.name==='query')fillOptions(e.target.value,editor.querySelector('[name=contactId]').value);});
  editor.addEventListener('submit',async e=>{
    e.preventDefault();const f=e.target,fields=f.elements,button=f.querySelector('[type=submit]');
    if(button.disabled)return;button.disabled=true;
    try{
      const contactId=editing.lockedId||fields.contactId.value;
      if(!findPerson(contactId))throw Error('请选择有效联系人');
      const old=editing.recordId?row('favor',editing.recordId):null;
      if(editing.recordId&&(!old||old.deleted||old.version!==editing.version))throw Error('这笔往来已更新，请重新打开编辑。');
      const raw=fields.amount.value;
      if(raw&&!/^\d+(?:\.\d{1,2})?$/.test(raw))throw Error('金额请填正数，最多保留两位小数');
      const [yuan,fen='']=raw.split('.');
      const value={contactId,direction:fields.direction.value,category:fields.category.value,amountCents:raw?Number(yuan)*100+Number(fen.padEnd(2,'0')):null,date:fields.date.value,note:fields.note.value.trim(),createdAt:old?.value.createdAt||new Date().toISOString()};
      if(old?.value.settlement)value.settlement=old.value.settlement;
      if(fields.returnOf){
        const original=getSummary(contactId)?.entries.find(e=>e.id===fields.returnOf.value);
        if(!original?.turnOpen)throw Error('对应的往来已处理，请重新打开回礼。');
        if(value.date<original.value.date)throw Error('回礼日期不能早于对应的往来。');
      }
      const returnOf=fields.returnOf?.value||(old?.value.direction===value.direction&&old.value.contactId===contactId?old.value.returnOf:null);
      if(returnOf)value.returnOf=returnOf;
      await saveMany([{kind:'favor',id:old?.id||crypto.randomUUID(),value}],true);
      editor.close(); if(history.open)openHistory(historyId);render();message('往来已保存');
    }catch(err){f.querySelector('[role=alert]').textContent=err.message;}finally{button.disabled=false;}
  });

  async function handle(button){
    const {favor:action,favorId:id}=button.dataset;
    if(action==='close-history'){history.close();return;}
    if(action==='close-editor'){editor.close();return;}
    if(action==='history'){openHistory(id);return;}
    if(action==='new'||action==='return'){openEditor(id,null,action==='return');return;}
    if(action==='follow'){
      const reminderId='favor-follow:'+id;
      const active=getSummary(id)?.followUp;
      await saveMany([{kind:'disposition',id:reminderId,value:{reminderId,action:'done'},deleted:!!active}],true);
      openHistory(id);return;
    }
    if(action==='resume'){
      const saved=row('disposition','favor:'+id);
      if(saved&&!saved.deleted)await saveMany([{kind:'disposition',id:saved.id,value:saved.value,deleted:true}],true);
      openHistory(id);return;
    }
    if(action==='snooze'){
      const reminderId='favor:'+id;
      await saveMany([{kind:'disposition',id:reminderId,value:{reminderId,action:'snooze',until:nextMonth(day())}}],true);
      openHistory(id);return;
    }
    const record=row('favor',id);
    if(!record||record.deleted){message('这笔往来已移除');return;}
    if(action==='edit'){openEditor(record.value.contactId,record);return;}
    const value={...record.value};
    if(action==='reopen')delete value.settlement;
    else if(action==='settle'){
      const entry=getSummary(value.contactId)?.entries.find(x=>x.id===id);
      if(!entry?.turnOpen||value.settlement){openHistory(value.contactId);return;}
      value.settlement={date:day(),amountCents:0,createdAt:new Date().toISOString()};
    }else return;
    await saveMany([{kind:'favor',id,value}],true);openHistory(value.contactId);
  }
  return {handle,refreshHistory(){if(history.open&&!editor.open)openHistory(historyId);}};
}
