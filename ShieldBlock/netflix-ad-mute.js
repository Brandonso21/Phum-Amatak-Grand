// Mute a positively identified Netflix commercial while visible player UI
// confirms it. Restore the original mute state as soon as evidence disappears.
(()=>{
  const host=location.hostname.toLowerCase();
  if(host!=='netflix.com'&&!host.endsWith('.netflix.com'))return;
  if(globalThis.__shieldBlockNetflixMuteRunning)return;
  globalThis.__shieldBlockNetflixMuteRunning=true;
  let enabled=false,timer=null,session=null,attempts=0,observer=null,candidate=null;
  const resumeText=/^.{0,180}\bresumes after (?:the )?ads[.!]?$/i;
  const adText=/^ad(?:\s+\d+\s+of\s+\d+)?(?:\s*[·|:-]\s*\d{1,2}:\d{2})?$/i;
  const normalize=value=>String(value||'').replace(/\s+/g,' ').trim();
  function visible(el){
    if(!el?.getClientRects().length)return false;
    const r=el.getBoundingClientRect(),s=getComputedStyle(el);
    return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none'&&s.opacity!=='0'&&!el.closest('[hidden],[aria-hidden="true"]');
  }
  function publish(state){
    const root=document.documentElement;
    root?.setAttribute('data-shieldblock-netflix-mute-state',state);
    root?.setAttribute('data-shieldblock-netflix-mute-count',String(attempts));
  }
  function identify(){
    if(!/^\/watch(?:\/|$)/.test(location.pathname))return null;
    const videos=[...document.querySelectorAll('video')].filter(v=>visible(v)&&!v.ended&&!v.paused&&v.readyState>=2);
    if(videos.length!==1)return null;
    // Check both exact signals in the watch-player UI. Never infer an ad
    // solely from a short duration or text in subtitles, cards, or a title.
    const root=document.querySelector('.watch-video')||document.querySelector('[data-uia="video-canvas"]')?.parentElement||document.body;
    if(!root)return null;
    let resume=false,badge=false;
    const nodes=root.querySelectorAll('span,div,p,[aria-label]');
    for(let i=0;i<nodes.length&&i<2500;i++){
      const el=nodes[i];
      // Leaf text (or an explicit aria-label) rather than a full container.
      const label=normalize(el.getAttribute('aria-label'));
      const direct=el.childElementCount===0?normalize(el.textContent):'';
      if(!resumeText.test(label)&&!resumeText.test(direct)&&!adText.test(label)&&!adText.test(direct))continue;
      if(el.closest('[class*="subtitle"],[class*="timedtext"],[data-uia*="subtitle"],button,[role="button"],a')||!visible(el))continue;
      if(resumeText.test(label)||resumeText.test(direct))resume=true;
      if(adText.test(label)||adText.test(direct))badge=true;
      if(resume&&badge)return videos[0];
    }
    return null;
  }
  function restore(){
    if(!session)return;
    const previous=session;session=null;
    previous.video.removeEventListener('emptied',reset);
    previous.video.removeEventListener('ended',reset);
    previous.video.removeEventListener('loadedmetadata',reset);
    try{if(previous.changed&&previous.video.muted)previous.video.muted=previous.original;}catch{}
  }
  function reset(){restore();candidate=null;publish(enabled?'ready':'off');}
  function tick(){
    if(!enabled){reset();return;}
    const video=identify();
    if(session){
      if(video!==session.video||video.currentSrc!==session.src){reset();return;}
      // Do not continually override a viewer who manually unmutes.
      if(session.changed&&!video.muted){session.changed=false;publish('ad-detected');return;}
      return;
    }
    if(!video){candidate=null;publish('ready');return;}
    const src=video.currentSrc;
    if(candidate?.video!==video||candidate?.src!==src){candidate={video,src,at:Date.now()};publish('ad-detected');return;}
    if(Date.now()-candidate.at<200)return;
    let original=video.muted,changed=false;
    try{if(!original){video.muted=true;changed=video.muted===true;}}catch{}
    session={video,src,original,changed};
    for(const event of ['emptied','ended','loadedmetadata'])video.addEventListener(event,reset);
    if(changed)attempts++;
    publish(video.muted?'muted':'ad-detected');
  }
  function apply(prefs){
    prefs=prefs||{};
    enabled=prefs.enabled!==false&&prefs.netflixMuteAds===true&&![...(prefs.allowSites||[]),...(prefs.compatSites||[])].some(d=>host===d||host.endsWith('.'+d));
    if(enabled){
      if(timer===null)timer=setInterval(tick,350);
      if(!observer&&document.documentElement){
        let last=0;
        observer=new MutationObserver(()=>{const now=Date.now();if(now-last>=150){last=now;tick();}});
        observer.observe(document.documentElement,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['aria-label','hidden','class','aria-hidden']});
      }
      tick();
    }else{
      if(timer!==null)clearInterval(timer);timer=null;
      observer?.disconnect();observer=null;reset();
    }
  }
  window.addEventListener('pagehide',reset);
  let prefsRevision=0;
  chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.prefs){prefsRevision++;apply(changes.prefs.newValue);}});
  const initialRevision=prefsRevision;
  chrome.storage.local.get('prefs').then(({prefs})=>{if(prefsRevision===initialRevision)apply(prefs);}).catch(()=>{});
})();
