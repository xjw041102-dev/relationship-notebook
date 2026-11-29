(() => {
  'use strict';
  const surfaces=new Map();let queued=false;
  function refresh(){
    queued=false;
    for(const [el,s] of surfaces)if(!el.isConnected){LiquidGlass.detach(s.node);s.node.remove();surfaces.delete(el);}
    for(const el of document.querySelectorAll('aside,main>header,.graph-mode .toolbar')){
      const frame=el.querySelector(':scope>.sq-frame'),fill=frame?.querySelector('.sq-fill');
      if(!frame||frame.hidden||!el.getBoundingClientRect().height){const s=surfaces.get(el);if(s)s.node.hidden=true;continue;}
      let s=surfaces.get(el);
      if(!s){const node=document.createElement('div');node.className='glass-material glass-surface';node.setAttribute('aria-hidden','true');s={node,signature:''};surfaces.set(el,s);el.prepend(node);}
      if(s.node.parentNode!==el)el.prepend(s.node);
      s.node.hidden=false;
      const signature=[frame.style.left,frame.style.top,frame.style.width,frame.style.height,fill.style.clipPath].join('|');
      if(s.signature!==signature){s.signature=signature;Object.assign(s.node.style,{left:frame.style.left,top:frame.style.top,width:frame.style.width,height:frame.style.height,clipPath:fill.style.clipPath});}
      if(!el.classList.contains('has-glass')){el.classList.add('has-glass');LiquidGlass.refract(s.node,{strength:22,bezel:18,blur:3,chroma:.12});}
    }
  }
  function schedule(){if(queued)return;queued=true;let done=false;const run=()=>{if(done)return;done=true;clearTimeout(timer);cancelAnimationFrame(raf);refresh();};const timer=setTimeout(run,80),raf=requestAnimationFrame(run);}
  window.addEventListener('contacts:surfaces',schedule);window.addEventListener('resize',schedule);refresh();
})();
