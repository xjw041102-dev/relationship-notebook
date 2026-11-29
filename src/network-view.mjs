// Canvas renderer with D3's ISC-licensed force, drag and zoom primitives.
// One draw per animation frame; no per-node DOM mutations during movement.
import {forceSimulation,forceManyBody,forceLink,forceCollide,forceX,forceY} from 'd3-force';
import {select} from 'd3-selection';
import {drag} from 'd3-drag';
import {zoom,zoomIdentity} from 'd3-zoom';
const positionCache=new Map(),viewCache=new Map();
const layoutKey='relationships-graph-layout-v4';
try{const stored=JSON.parse(localStorage.getItem(layoutKey)||'{}');for(const [id,n] of stored.positions||[])if([n.x,n.y,n.tx,n.ty,n.spread].every(Number.isFinite))positionCache.set(id,n);if(stored.view&&[stored.view.x,stored.view.y,stored.view.k].every(Number.isFinite))viewCache.set('main',stored.view);}catch{}
let previousVisible=new Map();
const short=(s,n=14)=>Array.from(s).length>n?Array.from(s).slice(0,n).join('')+'…':s;
const prefKey='relationships-graph-spread-v3';
const clamp=v=>Math.max(.65,Math.min(2.4,Number(v)||1.25));
export function mountNetwork(element,model,{onPerson=()=>{},viewKey='',onExpand=()=>{}}={}){
 const stage=element.querySelector('.constellation-stage'),canvas=element.querySelector('canvas'),surface=select(canvas),ctx=canvas.getContext('2d');
 canvas.dataset.mountedAt=String(performance.now());
 const context=element.querySelector('.graph-context span'),clearButton=element.querySelector('[data-network="clear"]'),slider=element.querySelector('[data-graph-spread]'),output=element.querySelector('.graph-spread output'),accessible=element.querySelector('.graph-accessible');
 let spread;try{spread=clamp(localStorage.getItem(prefKey));}catch{spread=1.25;}
 slider.value=Math.round(spread*100);output.textContent=Math.round(spread*100)+'%';
 let width=stage.clientWidth,height=stage.clientHeight,dpr=Math.min(devicePixelRatio||1,2),transform=zoomIdentity,selected=null,hover=null,dragging=false,paused=false,running=false,moreLabels=false,disposed=false,raf=0,labels=[],lastLabels=0,labelsDirty=true;
 const favorMode=model.mode==='favors';
 const nodes=[...model.nodes,...(favorMode?model.branches:[])].map(n=>({...n}));
 const links=(model.layoutLinks||model.links).map(l=>({...l})),byId=new Map(nodes.map(n=>[n.id,n])),adjacent=new Map(nodes.map(n=>[n.id,new Set([n.id])]));
 for(const l of links){adjacent.get(l.source).add(l.target);adjacent.get(l.target).add(l.source);}
 const branches=nodes.filter(n=>n.kind==='tag'||n.kind==='untagged');
 const ordered=[...nodes.filter(n=>n.kind==='person'),...(favorMode?[]:branches),byId.get('self')];
 const visibleEdges=favorMode?model.links.map(l=>({...l,source:byId.get(l.source),target:byId.get(l.target)})):links;
 const visualNeighbors=favorMode?new Map(ordered.map(n=>[n.id,new Set([n.id])])):adjacent;
 if(favorMode)for(const edge of visibleEdges){
  visualNeighbors.get(edge.source.id).add(edge.target.id);
  visualNeighbors.get(edge.target.id).add(edge.source.id);
 }
 // Bucket by width once so high-density and low-density edges keep their own canvas strokes.
 const edgeBins=new Map();
 for(const edge of visibleEdges){
  const width=edge.width||.6;
  if(!edgeBins.has(width))edgeBins.set(width,[]);
  edgeBins.get(width).push(edge);
 }

 let persistTimer=0,frameCount=0,tickCount=0;const born=performance.now(),reducedMotion=matchMedia('(prefers-reduced-motion:reduce)').matches;
 const searchIds=new Set(nodes.filter(n=>n.matched).map(n=>n.id)),searchContext=new Set(searchIds);for(const id of searchIds)for(const other of visualNeighbors.get(id)||[])searchContext.add(other);
 const exiting=[...previousVisible.values()].filter(n=>!byId.has(n.id)&&(!favorMode||n.kind==='person'));
 const signature=(model.layoutLinks||model.links).map(l=>l.source+'>'+l.target).join('|'),previous=viewCache.get(viewKey),sameTopology=previous?.signature===signature;
 paused=previous?.paused??reducedMotion;moreLabels=previous?.moreLabels||false;
 function seed(useCache=true){
  const weights=branches.reduce((s,n)=>s+Math.sqrt(n.count)+12,0);let angle=-Math.PI*.83;
  for(const n of branches){const arc=(Math.sqrt(n.count)+12)/weights*Math.PI*2,a=angle+arc/2;angle+=arc;
   const r=(260+Math.sqrt(n.count)*14)*spread;n.tx=Math.cos(a)*r*(width<600?.85:1.65);n.ty=Math.sin(a)*r*(width<600?1.2:.85);n.x=n.tx;n.y=n.ty;
  }
  const counts=new Map();
  for(const n of nodes){if(n.kind==='self'){n.x=n.y=n.tx=n.ty=0;n.fx=n.fy=0;continue;}
   if(n.kind==='person'){
    const parents=[...adjacent.get(n.id)].map(id=>byId.get(id)).filter(p=>p.kind!=='person'),primary=[...parents].sort((a,b)=>b.count-a.count)[0],i=counts.get(primary.id)||0;counts.set(primary.id,i+1);
    const a=i*2.399963229728653,r=(35+Math.sqrt(i)*(primary.count<60?32:17))*spread;
    const px=parents.reduce((s,p)=>s+p.tx,0)/parents.length,py=parents.reduce((s,p)=>s+p.ty,0)/parents.length;
    n.clusterSize=primary.count;n.seedRadius=r;n.tx=px+Math.cos(a)*r;n.ty=py+Math.sin(a)*r;n.x=n.tx;n.y=n.ty;
   }
   const old=useCache&&positionCache.get(n.id);if(old){const ratio=spread/old.spread;Object.assign(n,{x:old.x*ratio,y:old.y*ratio,tx:old.tx*ratio,ty:old.ty*ratio,fx:null,fy:null});}else{n.fx=null;n.fy=null;}n.vx=n.vy=0;
  }
 }
 seed(true);
 const simulation=forceSimulation(nodes).stop().alphaDecay(.025).velocityDecay(.32);
 function forces(){simulation
  .force('charge',forceManyBody().strength(n=>(n.kind==='self'?-140:n.kind==='person'?-12:-110)*spread*spread).distanceMax(450*spread))
  .force('link',forceLink(links).id(n=>n.id).distance(l=>l.kind==='branch'?(260+Math.sqrt(l.target.count)*14)*spread:l.target.seedRadius||60*spread).strength(l=>l.kind==='branch'?.055:.045))
  .force('collision',forceCollide().radius(n=>n.kind==='person'?Math.max(7*spread,n.radius+1):n.radius+22).iterations(1))
  .force('x',forceX(n=>n.tx).strength(.016)).force('y',forceY(n=>n.ty).strength(.016));}
 forces();
 function motionStatus(){const b=element.querySelector('[data-network="pause"]'),status=element.querySelector('.graph-motion-status');b.textContent=paused?'▶ 继续':running?'Ⅱ 暂停':'↻ 舒展';b.setAttribute('aria-pressed',String(paused));b.setAttribute('aria-label',paused?'继续动态布局':running?'暂停动态布局':'重新舒展布局');status.textContent=paused?'已暂停 · 可手动摆放':running?'自然舒展中':'已稳定 · 拖动可继续';canvas.dataset.motion=paused?'paused':running?'running':'settled';}
 function wake(alpha=.3){if(paused||document.hidden)return;running=true;simulation.alpha(Math.max(simulation.alpha(),alpha)).restart();motionStatus();}
 function remember(){if(disposed)return;for(const n of nodes)positionCache.set(n.id,{x:n.x,y:n.y,tx:n.tx,ty:n.ty,spread});const view={x:transform.x,y:transform.y,k:transform.k,width,height,selected,signature,paused,running,alpha:simulation.alpha(),moreLabels,query:model.query};viewCache.set(viewKey,view);try{localStorage.setItem(layoutKey,JSON.stringify({positions:[...positionCache].slice(-1800),view}));}catch{}}
 function deferRemember(){clearTimeout(persistTimer);persistTimer=setTimeout(remember,350);}
 function schedule(){if(!raf&&!disposed)raf=requestAnimationFrame(()=>{raf=0;draw();});}
 const screen=n=>({x:transform.applyX(n.x),y:transform.applyY(n.y)});
 const radius=n=>n.kind==='self'?Math.max(9,n.radius*transform.k):n.kind==='person'?n.radius*Math.max(.48,transform.k):Math.max(5,n.radius*transform.k);
 function pick(x,y){for(let i=ordered.length-1;i>=0;i--){const n=ordered[i],p=screen(n),r=Math.max(n.kind==='person'?6:13,radius(n)+3);if((p.x-x)**2+(p.y-y)**2<r*r)return n;}for(const l of labels){const p=screen(l.node),w=Array.from(l.text).length*l.font;if(x>=p.x-w/2&&x<=p.x+w/2&&y>=p.y+radius(l.node)+5&&y<=p.y+radius(l.node)+l.font+8)return l.node;}return null;}
 function layoutLabels(now){
  if(!labelsDirty&&now-lastLabels<(dragging?140:100))return;
  lastLabels=now;labelsDirty=false;const boxes=[];labels=[];let count=0;
  const id=hover||selected,neighbors=id?visualNeighbors.get(id):model.query?searchContext:null,prioritized=[...ordered].sort((a,b)=>((b.kind!=='person'?10:b.hasFavors?6:0)+(b.id===id||searchIds.has(b.id)?20:0))-((a.kind!=='person'?10:a.hasFavors?6:0)+(a.id===id||searchIds.has(a.id)?20:0)));
  for(const n of prioritized){const p=screen(n),branch=n.kind!=='person',focus=n.id===id||searchIds.has(n.id);
   if(p.x<0||p.x>width||p.y<0||p.y>height)continue;
   if(!branch&&!focus&&(count>=(moreLabels?110:transform.k<.5?12:transform.k<.8?28:65)||transform.k<.2&&!n.hasFavors||neighbors&&!neighbors.has(n.id)))continue;
   const text=short(n.name,branch?20:14),font=branch?12:10,w=Array.from(text).length*font+10,h=font+7,box={x:p.x-w/2,y:p.y+radius(n)+5,w,h};
   if(!focus&&boxes.some(b=>box.x<b.x+b.w&&box.x+box.w>b.x&&box.y<b.y+b.h&&box.y+box.h>b.y))continue;
   boxes.push(box);labels.push({node:n,text,font});if(!branch)count++;
  }
 }
 function draw(){
  if(disposed)return;const start=performance.now();ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
  const id=hover||selected,neighbors=id?visualNeighbors.get(id):model.query?searchContext:null,fade=reducedMotion?1:Math.min(1,(start-born)/260);
  // Batch edges with the same visual style into a single path.
  for(const [lineWidth,batch] of edgeBins)for(const active of [false,true]){
   ctx.beginPath();
   for(const l of batch){
    const lit=id?(l.source.id===id||l.target.id===id):!!model.query&&(searchIds.has(l.source.id)||searchIds.has(l.target.id));
    if(lit!==active)continue;
    const a=screen(l.source),b=screen(l.target);
    ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
   }
   ctx.strokeStyle=active?'#abb2c0':id?'#34373c':favorMode?'#666b74':'#343434';
   ctx.lineWidth=lineWidth+(active?.35:0);ctx.stroke();
  }
  for(const n of ordered){const p=screen(n),r=radius(n);if(p.x<-r||p.x>width+r||p.y<-r||p.y>height+r)continue;ctx.globalAlpha=(neighbors&&!neighbors.has(n.id)?.18:1)*(previousVisible.has(n.id)?1:fade);ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fillStyle=n.kind==='person'?n.color:n.kind==='self'?'#f5a524':n.kind==='tag'?'#54b65a':'#8b8b8b';ctx.fill();if(n.outline){ctx.strokeStyle=n.outline;ctx.lineWidth=.75;ctx.stroke();}if(n.id===id||searchIds.has(n.id)){ctx.beginPath();ctx.arc(p.x,p.y,r+3,0,Math.PI*2);ctx.strokeStyle='#c7b9f5';ctx.lineWidth=1.25;ctx.stroke();}}
  for(const n of exiting){if(fade>=1)break;const p=screen(n);ctx.globalAlpha=(1-fade)*.5;ctx.beginPath();ctx.arc(p.x,p.y,radius(n),0,Math.PI*2);ctx.fillStyle=n.color||'#54b65a';ctx.fill();}ctx.globalAlpha=1;
  layoutLabels(start);ctx.textAlign='center';ctx.textBaseline='top';
  for(const l of labels){const n=l.node,p=screen(n);ctx.globalAlpha=(neighbors&&!neighbors.has(n.id)?.18:1)*(previousVisible.has(n.id)?1:fade);ctx.font=`${n.kind==='self'?600:400} ${l.font}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;ctx.fillStyle=n.id===id||searchIds.has(n.id)?'#f1ecff':n.kind==='self'?'#e0ba7d':n.kind==='person'?'#888888':'#b6b6b6';ctx.fillText(l.text,p.x,p.y+radius(n)+5);}
  ctx.globalAlpha=1;canvas.dataset.drawMs=(performance.now()-start).toFixed(2);canvas.dataset.nodes=nodes.length;canvas.dataset.frames=String(++frameCount);canvas.dataset.ticks=String(tickCount);if(fade<1)schedule();
 }
 function announce(){const n=byId.get(hover||selected);context.textContent=n?n.kind==='person'?n.name+' · '+(favorMode?n.favorSummary:(n.rating||'未评级')+(n.tags.length?' · '+n.tags.join(' / '):' · 未打标签')):n.kind==='self'?'我的关系网络':n.name+' · '+n.count+' 位联系人':'拖动节点 · 滚轮缩放 · 点击查看';clearButton.hidden=!selected;labelsDirty=true;schedule();}
 const zoomer=zoom().extent(()=>[[0,0],[width,height]]).scaleExtent([.08,6]).clickDistance(5).filter(e=>{if(e.button||e.ctrlKey&&e.type!=='wheel')return false;if(e.type==='mousedown'||e.type==='touchstart'&&e.touches.length===1){const r=canvas.getBoundingClientRect(),p=e.touches?.[0]||e;if(pick(p.clientX-r.left,p.clientY-r.top))return false;}return true;}).on('zoom',e=>{transform=e.transform;element.querySelector('.graph-scale').textContent=Math.round(transform.k*100)+'%';labelsDirty=true;schedule();deferRemember();});
 surface.call(zoomer).on('dblclick.zoom',null);
 function fit(subset=ordered){if(!subset.length)return;const xs=subset.map(n=>n.x),ys=subset.map(n=>n.y),x0=Math.min(...xs)-35,x1=Math.max(...xs)+35,y0=Math.min(...ys)-45,y1=Math.max(...ys)+60,k=Math.max(.08,Math.min(1.5,(width-70)/(x1-x0),(height-75)/(y1-y0)));surface.call(zoomer.transform,zoomIdentity.translate(width/2-k*(x0+x1)/2,height/2-k*(y0+y1)/2).scale(k));}
 function locate(id){const n=byId.get(id);if(!n)return;selected=n.id;hover=null;const k=Math.max(transform.k,.85);surface.call(zoomer.transform,zoomIdentity.translate(width*.38-k*n.x,height*.48-k*n.y).scale(k));announce();}
 function activate(n){if(!n){selected=null;hover=null;announce();return;}if(n.kind==='person'){if(favorMode){selected=n.id;hover=null;announce();}onPerson(n.contactId);return;}selected=n.kind==='self'||selected===n.id?null:n.id;hover=null;announce();fit(selected?ordered.filter(x=>visualNeighbors.get(selected).has(x.id)):ordered);}
 // Favour lines are directly inspectable. Keep drag hit testing restricted to nodes.
 function pickFavorEdge(x,y){
  if(!favorMode)return null;
  let nearest=null,best=Infinity;
  for(const edge of visibleEdges){
   const a=screen(edge.source),b=screen(edge.target),dx=b.x-a.x,dy=b.y-a.y;
   const length=dx*dx+dy*dy;
   if(!length)continue;
   const t=((x-a.x)*dx+(y-a.y)*dy)/length;
   if(t<=0||t>=1)continue;
   const d=(a.x+t*dx-x)**2+(a.y+t*dy-y)**2;
   if(d<best&&d<=(3+edge.width/2)**2){best=d;nearest=edge.target;}
  }
  return nearest;
 }
 function pickVisual(x,y){return pick(x,y)||pickFavorEdge(x,y);}
 surface.on('mousemove.hover',e=>{if(dragging)return;const rect=canvas.getBoundingClientRect(),n=pickVisual(e.clientX-rect.left,e.clientY-rect.top);if(hover!==(n?.id||null)){hover=n?.id||null;canvas.style.cursor=n?'pointer':'grab';announce();}})
 .on('mouseleave.hover',()=>{if(!dragging){hover=null;announce();}})
 .on('click.node',e=>{if(!e.defaultPrevented){const r=canvas.getBoundingClientRect();activate(pickVisual(e.clientX-r.left,e.clientY-r.top));}})
 .on('keydown.camera',e=>{if(['+','=','-','0','Escape','Enter'].includes(e.key)){e.preventDefault();if(e.key==='Escape')activate(null);else if(e.key==='0')fit();else if(e.key==='Enter'&&nodes.filter(n=>n.kind==='person').length===1)onPerson(nodes.find(n=>n.kind==='person').contactId);else if(e.key!=='Enter')surface.call(zoomer.scaleBy,e.key==='-'?.8:1.25);}});
 surface.call(drag().container(()=>canvas).clickDistance(5).subject(e=>{const n=pick(e.x,e.y);return n?{node:n,x:transform.applyX(n.x),y:transform.applyY(n.y)}:null;})
  .on('start',e=>{dragging=true;hover=e.subject.node.id;const n=e.subject.node;n.fx=n.x;n.fy=n.y;if(!paused){simulation.alphaTarget(.22);wake(.35);}announce();})
  .on('drag',e=>{const n=e.subject.node,x=transform.invertX(e.x),y=transform.invertY(e.y),dx=x-n.x,dy=y-n.y;n.x=n.fx=x;n.y=n.fy=y;
   // Let immediate neighbours absorb one third of the drag displacement.
   // The grabbed node stays under the pointer while its links stretch less.
   for(const id of visualNeighbors.get(n.id)){const other=byId.get(id);if(other===n||other.kind==='self'||other.fx!=null)continue;
    const followsBranch=n.kind!=='person'&&other.kind==='person',follow=paused?(followsBranch?1:0):1/3;
    other.x+=dx*follow;other.y+=dy*follow;
    if(followsBranch){other.tx+=dx;other.ty+=dy;}
   }
   if(n.kind!=='person'){n.tx=x;n.ty=y;forces();}labelsDirty=true;schedule();})
  .on('end',e=>{const n=e.subject.node;dragging=false;hover=null;if(n.kind==='person'){n.tx+=(n.x-n.tx)*.2;n.ty+=(n.y-n.ty)*.2;}if(n.kind!=='self')n.fx=n.fy=null;forces();simulation.alphaTarget(0);announce();wake(.32);deferRemember();}));
 function resize(){const w=stage.clientWidth,h=stage.clientHeight;dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);const dx=(w-width)/2,dy=(h-height)/2;width=w;height=h;surface.call(zoomer.transform,zoomIdentity.translate(transform.x+dx,transform.y+dy).scale(transform.k));labelsDirty=true;schedule();}
 function adjustSpread(){const next=clamp(Number(slider.value)/100),ratio=next/spread;spread=next;output.textContent=Math.round(spread*100)+'%';for(const n of nodes){n.x*=ratio;n.y*=ratio;n.tx*=ratio;n.ty*=ratio;n.seedRadius*=ratio;if(n.fx!=null){n.fx*=ratio;n.fy*=ratio;}}simulation.stop();forces();labelsDirty=true;schedule();try{localStorage.setItem(prefKey,String(spread));}catch{}}
 slider.addEventListener('input',adjustSpread);
 const finishSpread=()=>{wake(.3);deferRemember();};slider.addEventListener('change',finishSpread);
 function controls(e){const b=e.target.closest('[data-network]');if(!b)return;
  switch(b.dataset.network){
   case'in':surface.call(zoomer.scaleBy,1.3);break;case'out':surface.call(zoomer.scaleBy,1/1.3);break;
   case'clear':case'fit':selected=hover=null;announce();fit();deferRemember();break;
   case'reset':seed(false);forces();selected=hover=null;fit();announce();wake(.55);deferRemember();break;
   case'pause':if(!paused&&running){paused=true;running=false;simulation.alphaTarget(0).stop();}else{paused=false;for(const n of nodes)if(n.kind!=='self'){n.fx=n.fy=null;n.vx+=(Math.random()-.5)*10;n.vy+=(Math.random()-.5)*10;}wake(.55);}motionStatus();deferRemember();break;
   case'labels':moreLabels=!moreLabels;b.setAttribute('aria-pressed',String(moreLabels));labelsDirty=true;schedule();deferRemember();break;case'expand':onExpand();break;
  }
 }
 element.addEventListener('click',controls);
 // Keyboard users can reach branches and search results without 805 tab stops.
 for(const n of [...(favorMode?[]:branches),...nodes.filter(n=>n.kind==='self'||n.kind==='person'&&(model.count<=50||n.matched||favorMode&&n.hasFavors&&visibleEdges.length<=50))]){const b=document.createElement('button');b.textContent=n.name;b.setAttribute('aria-label',n.kind==='person'?'查看 '+n.name+' · '+(favorMode?n.favorSummary:(n.rating||'未评级')):'聚焦 '+n.name);b.onclick=()=>activate(n);accessible.append(b);}
 simulation.on('tick',()=>{tickCount++;schedule();}).on('end',()=>{running=false;labelsDirty=true;motionStatus();remember();schedule();});
 resize();if(previous){selected=visualNeighbors.has(previous.selected)?previous.selected:null;surface.call(zoomer.transform,zoomIdentity.translate(previous.x+(width-(previous.width||width))/2,previous.y+(height-(previous.height||height))/2).scale(previous.k));}else fit();
 if(model.query&&model.query!==previous?.query&&searchIds.size)fit(nodes.filter(n=>searchContext.has(n.id)));announce();
 if(!paused){if(!sameTopology)wake(.22);else if(previous?.running)wake(previous.alpha||.08);}motionStatus();
 const observer=new ResizeObserver(()=>{if(stage.clientWidth!==width||stage.clientHeight!==height)resize();});observer.observe(stage);
 const visibility=()=>{if(document.hidden){simulation.stop();remember();}else if(running&&!paused)wake(.1);};document.addEventListener('visibilitychange',visibility);window.addEventListener('pagehide',remember);
 return {fit,locate,destroy(){remember();previousVisible=new Map(ordered.map(n=>[n.id,{...n}]));disposed=true;clearTimeout(persistTimer);simulation.stop();observer.disconnect();if(raf)cancelAnimationFrame(raf);surface.on('.zoom',null).on('.drag',null).on('.hover',null).on('.node',null).on('.camera',null);element.removeEventListener('click',controls);slider.removeEventListener('input',adjustSpread);slider.removeEventListener('change',finishSpread);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',remember);accessible.replaceChildren();}};
}
