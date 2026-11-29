(() => {
  'use strict';
  const ns='http://www.w3.org/2000/svg', states=new Map(), observed=new Set(), visible=new Set(), dirty=new Set();
  const selector='aside,nav,main>header,.graph-mode .toolbar,#content,.card,.birthday-overview,.empty,.panel,.gate-card,.constellation,.view-switch,.graph-rating-choice,.graph-tools,.dialog-head,.dialog-footer,button:not(.graph-accessible button),select,input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=hidden]),textarea';
  const properties=['position','top','right','bottom','left','transition','background-color','background-image','background-size','background-position','background-repeat','background-origin','border-color','border-radius'];
  const saved=el=>Object.fromEntries(properties.map(k=>[k,[el.style.getPropertyValue(k),el.style.getPropertyPriority(k)]]));
  let queued=false, rescan=true;
  const svgEl=t=>document.createElementNS(ns,t);
  const xml=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const path=(w,h,r,extra={})=>FigmaSquircle.getSvgPath({width:Math.max(.1,w),height:Math.max(.1,h),cornerRadius:Math.max(0,Math.min(r,w/2,h/2)),cornerSmoothing:.6,preserveSmoothing:true,...extra});
  const resize=new ResizeObserver(entries=>{entries.forEach(e=>dirty.add(e.target));schedule();});
  const intersection=new IntersectionObserver(entries=>{for(const e of entries){if(e.isIntersecting){visible.add(e.target);dirty.add(e.target);}else visible.delete(e.target);}schedule();},{rootMargin:'160px'});
  const mutations=new MutationObserver(records=>{
    let changed=false;
    for(const m of records){
      if(m.target.closest?.('.sq-frame,.glass-material,#liquid-glass-filters'))continue;
      if(m.type==='attributes'){
        if(m.attributeName==='class'&&strip(m.oldValue)===strip(m.target.className))continue;
        if(m.target===document.body||m.target.matches?.('#shell,dialog')){rescan=true;changed=true;continue;}
        const el=m.target.closest?.(selector);if(el){dirty.add(el);changed=true;}
      }else{
        const nodes=[...m.addedNodes,...m.removedNodes];
        if(nodes.every(n=>n.nodeType===1&&n.matches('.sq-frame,.glass-material,svg[data-glass-filters]')))continue;
        const el=m.target.closest?.('button,.graph-rating-choice');
        if(el){dirty.add(el);changed=true;}
        else if(nodes.some(n=>n.nodeType===1&&!n.matches('.graph-scale,.graph-motion-status'))){rescan=true;changed=true;}
      }
    }
    if(changed)schedule();
  });
  const strip=s=>String(s||'').split(/\s+/).filter(c=>!['sq-host','sq-control','sq-tall','has-glass'].includes(c)).join(' ');
  const watch=()=>mutations.observe(document.body,{subtree:true,childList:true,attributes:true,attributeOldValue:true,attributeFilter:['class','disabled','aria-pressed','hidden','open']});
  function schedule(){
    if(queued)return;queued=true;let finished=false;
    const run=()=>{if(finished)return;finished=true;clearTimeout(timer);cancelAnimationFrame(raf);queued=false;flush();};
    const timer=setTimeout(run,80),raf=requestAnimationFrame(run);
  }
  function restore(el,s){for(const [k,[v,p]] of Object.entries(s.inline)){if(v)el.style.setProperty(k,v,p);else el.style.removeProperty(k);}}
  function remove(el,s){el.classList.remove('sq-host','sq-control','sq-tall');s.frame?.remove();restore(el,s);resize.unobserve(el);states.delete(el);}
  function paint(el){
    if(!el.isConnected)return;
    let s=states.get(el);
    if(!s){s={inline:saved(el),control:el.matches('select,input,textarea')};states.set(el,s);resize.observe(el);}
    restore(el,s);el.style.setProperty('transition','none','important');el.classList.remove('sq-host','sq-control','sq-tall');
    const c=getComputedStyle(el),rect=el.getBoundingClientRect(),desktop=matchMedia('(min-width:701px)').matches;
    const sidebar=el.matches('aside'),header=el.matches('main>header,.graph-mode .toolbar'),content=el.id==='content',expanded=document.body.classList.contains('graph-expanded');
    if(rect.width<=0||rect.height<=0||(content&&expanded)){if(s.frame)s.frame.hidden=true;return;}
    const widths=['Top','Right','Bottom','Left'].map(k=>parseFloat(c['border'+k+'Width'])||0);
    const colours=['Top','Right','Bottom','Left'].map(k=>c['border'+k+'Color']);
    const gutter=sidebar?8:header?(el.matches('.toolbar')?-5:-12):content?(desktop?-12:-5):0;
    const w=rect.width-gutter*2,h=rect.height-gutter*2;
    if(h>4096){if(s.frame)s.frame.hidden=true;el.classList.add('sq-tall');return;}
    const panel=sidebar||header||content||el.matches('.constellation,.gate-card'),card=el.matches('.card,.birthday-overview,.empty,.panel'),date=el.matches('input[type=date]');
    const r=expanded&&el.matches('.constellation')?0:Math.min(panel?26:card||el.matches('.dialog-head,.dialog-footer')?22:date?18:12,w/3,h*.4);
    const extra=el.matches('.dialog-head')?{bottomLeftCornerRadius:0,bottomRightCornerRadius:0}:el.matches('.dialog-footer')?{topLeftCornerRadius:0,topRightCornerRadius:0}:{};
    const d=path(w,h,r,extra),sw=.9,inset=sw/2,edge=path(w-sw,h-sw,r-inset,extra);
    let color=c.backgroundColor;
    if(header||content)color='#f5f5f7';
    if(sidebar)color='#e7e8ed';
    if(sidebar||header||content)colours.fill('#d9dce4');
    const hasBorder=sidebar||header||content||widths.some(Boolean);
    if(s.control){
      if(c.backgroundImage!=='none')return;
      const arrow=el.matches('select:not([multiple])')?`<svg xmlns="${ns}" viewBox="0 0 12 8"><path d="M1 1.5L6 6.5L11 1.5" fill="none" stroke="${xml(c.color)}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`:null;
      const svg=`<svg xmlns="${ns}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><path d="${d}" fill="${xml(color)}"/><path d="${edge}" transform="translate(${inset} ${inset})" fill="none" stroke="${xml(colours[0])}" stroke-width="${hasBorder?sw:0}"/></svg>`;
      el.classList.add('sq-control');
      el.style.setProperty('background-image',(arrow?`url("data:image/svg+xml,${encodeURIComponent(arrow)}"),`:'')+`url("data:image/svg+xml,${encodeURIComponent(svg)}")`,'important');
      el.style.setProperty('background-color','transparent','important');el.style.setProperty('background-origin','border-box','important');el.style.setProperty('background-size',arrow?'12px 8px,100% 100%':'100% 100%','important');
      el.style.setProperty('background-position',arrow?'right 12px center,center':'center','important');el.style.setProperty('background-repeat','no-repeat','important');el.style.setProperty('border-color','transparent','important');el.style.setProperty('border-radius',r+'px');return;
    }
    if(!s.frame){
      const frame=document.createElement('span');frame.className='sq-frame';frame.setAttribute('aria-hidden','true');
      const fill=document.createElement('span');fill.className='sq-fill';const svg=svgEl('svg');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
      s.edges=Array.from({length:4},()=>{const p=svgEl('path');p.setAttribute('fill','none');svg.append(p);return p;});
      frame.append(fill,svg);Object.assign(s,{frame,fill,svg});
    }
    if(s.frame.parentNode!==el)el.prepend(s.frame);
    s.frame.hidden=false;
    if(c.position==='static'){el.style.position='relative';for(const k of ['top','right','bottom','left'])el.style[k]='auto';}
    Object.assign(s.frame.style,{left:(gutter-widths[3])+'px',top:(gutter-widths[0])+'px',width:w+'px',height:h+'px',filter:panel||card?'drop-shadow(0 2px 3px rgba(38,51,75,.025)) drop-shadow(0 7px 15px rgba(38,51,75,.035))':'none'});
    for(const key of ['backgroundImage','backgroundSize','backgroundPosition','backgroundRepeat','backgroundOrigin','backgroundClip','backgroundAttachment'])s.fill.style[key]=c[key];
    s.fill.style.backgroundColor=color;s.fill.style.clipPath=`path('${d}')`;
    s.svg.setAttribute('viewBox',`0 0 ${w} ${h}`);
    const polygons=[`0 0,${w}px 0,${w/2}px ${h/2}px`,`${w}px 0,${w}px ${h}px,${w/2}px ${h/2}px`,`0 ${h}px,${w}px ${h}px,${w/2}px ${h/2}px`,`0 0,0 ${h}px,${w/2}px ${h/2}px`];
    s.edges.forEach((p,i)=>{p.setAttribute('d',edge);p.setAttribute('transform',`translate(${inset},${inset})`);p.setAttribute('stroke',colours[i]);p.setAttribute('stroke-width',sidebar||header||content||widths[i]?sw:0);p.setAttribute('stroke-opacity',panel||card?'.85':'1');p.style.clipPath=`polygon(${polygons[i]})`;});
    el.classList.add('sq-host');
  }
  function flush(){
    mutations.disconnect();
    try{
      if(rescan){
        rescan=false;const targets=new Set(document.querySelectorAll(selector));
        for(const [el,s] of states)if(!targets.has(el)||!el.isConnected)remove(el,s);
        for(const el of observed)if(!targets.has(el)||!el.isConnected){intersection.unobserve(el);observed.delete(el);visible.delete(el);}
        for(const el of targets){
          if(el.closest('.people-row')){if(!observed.has(el)){observed.add(el);intersection.observe(el);}if(visible.has(el))dirty.add(el);}
          else dirty.add(el);
        }
      }
      for(const el of dirty)if(!observed.has(el)||visible.has(el))paint(el);
      dirty.clear();
    }finally{watch();window.dispatchEvent(new Event('contacts:surfaces'));}
  }
  for(const type of ['pointerover','pointerout','pointerdown','pointerup','pointercancel','focusin','focusout','keydown','keyup','change'])document.addEventListener(type,e=>{
    const el=e.target.closest?.('button,select,input,textarea,.graph-rating-choice');
    if(el?.matches(selector)&&(!type.startsWith('pointero')||!el.contains(e.relatedTarget))){dirty.add(el);schedule();}
  },true);
  window.addEventListener('resize',()=>{rescan=true;schedule();});document.fonts?.ready.then(()=>{rescan=true;schedule();});
  watch();flush();
})();
