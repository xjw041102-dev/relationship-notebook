import {contactSearchText} from './core.js';
export const RATING_NODE_STYLES=Object.freeze({
 X:{color:'#ff786e',radius:5.8,label:'X · 优先'},
 Y:{color:'#55c6ff',radius:5,label:'Y · 持续'},
 Z:{color:'#bd94ff',radius:4.3,label:'Z · 保持'},
 none:{color:'#858585',radius:3,label:'未评级'}
});
const amounts = new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
function interpolateColor(start,end,weight){
 const channels=start.map((value,i)=>Math.round(value+(end[i]-value)*weight));
 return '#'+channels.map(c=>c.toString(16).padStart(2,'0')).join('');
}
export function favorAppearance(summary){
 const difference=summary?.differenceCents||0;
 const turns=summary?.turnBalance||0,age=Math.max(0,summary?.turnAgeDays||0);
 const days=summary?.daysInYear||0,hasHistory=!!summary?.entries?.length;
 const blend=Math.abs(difference)/(Math.abs(difference)+30000);
 const received=summary?.receivedTotalCount||0,given=summary?.givenTotalCount||0;
 let status=received&&given?'有来有回':'无需回礼';
 if(turns)status=(turns>0?'我待回礼 ':'待对方回礼 ')+Math.abs(turns)+' 次';
 const details=hasHistory?[
  status,
  ...(turns?['最早待回礼 '+age+' 天']:[]),
  '累计收 '+received+' 次、给 '+given+' 次',
  summary?.differenceCents===null?'金额待补':difference?(difference>0?'对方多给约 ':'我多给约 ')+amounts.format(Math.abs(difference)/100)+' 元':'收给金额相同',
  '近一年往来 '+days+' 天'
 ]:['暂无人情往来'];
 if(summary?.followUp)details.unshift('特别跟进');
 return {
  color:difference>0?interpolateColor([250,156,143],[157,36,54],blend):
   difference<0?interpolateColor([58,134,187],[207,243,255],blend):'#858585',
  radius:turns?5.2+7*age/(age+120):3,
  outline:difference>0?'#f49d9e':null,
  width:!hasHistory?0:days>=7?4.2:days>=4?2.8:days>=2?1.8:days===1?1.05:.6,
  summary:details.join(' · ')
 };
}
// A person is a single node even when several labels point to them.
export function networkModel(contacts,{tag='',query='',hideUntagged=false,ratings=null,searchMode='filter',mode='rating',favors=new Map()}={}){
 const unique=[...new Map(contacts.map(c=>[c.id,c])).values()].filter(c=>!c.deleted);
 const q=query.trim().toLocaleLowerCase();
 const matches=c=>!q||contactSearchText(c).includes(q);
 const people=unique.filter(c=>{
  const tags=c.value.tags||[];
  return (!ratings||ratings.includes(c.value.rating||'none'))&&(!hideUntagged||tags.length)&&(!tag||(tag==='__untagged__'?!tags.length:tags.includes(tag)))&&(searchMode==='highlight'||matches(c));
 }).sort((a,b)=>a.id.localeCompare(b.id));
 const nodes=[{id:'self',kind:'self',name:'我',radius:15}],links=[],groups=new Map();
 for(const c of people){
  const tags=[...new Set(c.value.tags||[])];
  const memberships=tags.length?tags.map(t=>({id:'tag:'+t,name:t,kind:'tag'})):[{id:'untagged',name:'未打标签',kind:'untagged'}];
  nodes.push({id:'person:'+c.id,contactId:c.id,kind:'person',name:c.value.name,rating:c.value.rating||'',matched:!!q&&matches(c),searchText:contactSearchText(c),...(RATING_NODE_STYLES[c.value.rating]||RATING_NODE_STYLES.none),tags:[...tags]});
  for(const t of memberships){if(!groups.has(t.id))groups.set(t.id,{...t,count:0,radius:10});groups.get(t.id).count++;links.push({source:t.id,target:'person:'+c.id,kind:'membership'});}
 }
 const branches=[...groups.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'zh-CN'));
 for(const b of branches){nodes.push(b);links.push({source:'self',target:b.id,kind:'branch'});}
 const isFavors=mode==='favors';
 const favorLinks=[];
 if(isFavors){
  for(const person of nodes.filter(n=>n.kind==='person')){
   const style=favorAppearance(favors.get(person.contactId));
   Object.assign(person,{radius:style.radius,color:style.color,outline:style.outline,favorSummary:style.summary,hasFavors:style.width>0});
   if(style.width)favorLinks.push({source:'self',target:person.id,kind:'favor',width:style.width});
  }
 }
 return {mode,
  nodes:isFavors?nodes.filter(n=>n.kind==='self'||n.kind==='person'):nodes,
  links:isFavors?favorLinks:links,branches,
  // Keep the existing layout when displaying the direct, personal links.
  layoutLinks:isFavors?links:undefined,
  total:unique.length,count:people.length,tagCount:branches.filter(n=>n.kind==='tag').length,title:tag==='__untagged__'?'未打标签':tag||'关系图谱',query:q,matches:people.filter(matches).map(c=>c.id),searchMode};
}
export function graphMarkup(m,esc){
 const favorMode=m.mode==='favors';
 const modeSwitch=`<div class="graph-mode-switch" role="group" aria-label="图谱模式"><button type="button" data-graph-mode="rating" aria-pressed="${!favorMode}">关系等级</button><button type="button" data-graph-mode="favors" aria-pressed="${favorMode}">人情往来</button></div>`;
 const favorLegend='<span><i class="legend-favor-owe"></i>红色越深，对方多给越多</span><span><i class="legend-favor-due"></i>蓝色越浅，我多给越多</span><span><i class="legend-favor-clear"></i>无金额差或待补</span><span>点越大，待回礼越久</span><span>线越粗，近一年往来天数越多</span>';
 const ratingLegend='<span><i class="legend-tag"></i>标签</span>'+Object.entries(RATING_NODE_STYLES).map(([rating,style])=>`<span><i class="legend-rating-${rating}"></i>${esc(style.label)}</span>`).join('');
 return `<section class="constellation" aria-label="关系图谱"><div class="constellation-top"><div><span class="graph-kicker">PERSONAL NETWORK</span><h2>${esc(m.title)}</h2><p class="graph-summary">${m.count} 位联系人 <span>·</span> ${favorMode?m.links.length+' 位有往来':m.tagCount+' 个标签'}</p></div><div class="graph-top-actions"><label class="graph-check"><input id="graph-hide-untagged" type="checkbox">只看已打标签</label><button type="button" data-network="expand" aria-label="展开关系图" title="展开关系图">⤢</button></div></div><div class="graph-layout-controls">${modeSwitch}<label class="graph-spread">疏密 <span>紧凑</span><input data-graph-spread type="range" min="65" max="240" step="5" value="125" aria-label="图谱疏密"><span>分散</span><output>125%</output></label><button type="button" class="graph-motion" data-network="pause" aria-pressed="false">Ⅱ 暂停</button><small class="graph-motion-status" role="status">自然舒展中</small></div><div class="constellation-stage"><canvas class="constellation-canvas" role="img" tabindex="0" aria-label="关系图谱：滚轮缩放、拖动节点或空白，搜索姓名可定位联系人"></canvas><div class="graph-accessible"></div><div class="graph-context" aria-live="polite"><span>以我为中心，沿标签认识每一条连接</span><button data-network="clear" hidden>回到全图</button></div><div class="graph-empty-state" ${m.count?'hidden':''}>没有匹配的联系人<br><small>试试其他姓名、标签或评级</small></div><div class="graph-tools" aria-label="图谱操作"><button data-network="in" aria-label="放大关系图" title="放大">＋</button><button data-network="out" aria-label="缩小关系图" title="缩小">−</button><span></span><button data-network="fit" aria-label="适应全部节点" title="适应全图">⊙</button><button data-network="reset" aria-label="重新布局" title="重新布局">↻</button><button data-network="labels" aria-label="显示更多姓名" aria-pressed="false" title="显示更多姓名">Aa</button></div><span class="graph-scale" aria-hidden="true">100%</span></div><div class="constellation-footer"><div class="graph-legend"><span><i class="legend-self"></i>我</span>${favorMode?favorLegend:ratingLegend}</div><span class="graph-gesture-hint">拖动节点 · 滚轮缩放 · 点击查看</span></div></section>`;}
