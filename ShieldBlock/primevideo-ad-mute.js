// Optional quiet fallback. Independently implemented around Prime Video's
// visible, dedicated ad timer. Never seek, speed up, replace or reload media.
(()=>{
  const host=location.hostname.toLowerCase();
  const matches=d=>host===d||host.endsWith('.'+d);
  if(!['primevideo.com','amazon.com'].some(matches)||globalThis.__shieldBlockPrimeMuteRunning)return;
  globalThis.__shieldBlockPrimeMuteRunning=true;
  const PLAYER='#dv-web-player,.webPlayerSDKContainer,.atvwebplayersdk-player-container';
  const AD='.atvwebplayersdk-ad-timer-remaining-time,.atvwebplayersdk-ad-timer';
  const normalize=s=>String(s||'').replace(/\s+/g,' ').trim();
  // Dedicated player timer must show a real countdown (optionally "Ad").
  const countdown=/^(?:ad\s*[·:–-]?\s*)?\d{1,2}:[0-5]\d$/i;
  let enabled=false,interval=null,session=null,candidate=null,manualOverride=null,suspended=false;
  function publish(state){
    document.documentElement?.setAttribute('data-shieldblock-prime-mute-state',state);
  }
  function visible(el){
    if(!el?.getClientRects().length||el.closest('[hidden],[inert],[aria-hidden="true"]'))return false;
    const r=el.getBoundingClientRect(),s=getComputedStyle(el);
    return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden'&&s.opacity!=='0';
  }
  function identify(){
    const player=document.querySelector(PLAYER);
    if(!player||!visible(player))return null;
    const videos=[...player.querySelectorAll('video')].filter(v=>visible(v)&&!v.ended&&v.readyState>=2);
    if(videos.length!==1)return null;
    const video=videos[0];
    if(![...player.querySelectorAll(AD)].some(el=>visible(el)&&[el.textContent,el.getAttribute('aria-label')].some(s=>countdown.test(normalize(s)))))return null;
    return video;
  }
  function restore(){
    if(!session)return;
    const old=session;session=null;
    for(const event of ['ended','emptied','loadedmetadata'])old.video.removeEventListener(event,reset);
    // Only undo our own change. Honor a viewer who explicitly unmutes.
    if(old.changed&&old.video.muted)try{old.video.muted=false;}catch{}
  }
  function reset(){
    restore();candidate=null;manualOverride=null;
    publish(enabled&&!suspended?'ready':'off');
  }
  function tick(){
    if(!enabled||suspended)return;
    const video=identify();
    if(session&&(!video||session.video!==video||session.src!==video.currentSrc)){reset();return;}
    if(!video){candidate=null;manualOverride=null;publish('ready');return;}
    if(session){
      if(!video.muted){session.changed=false;manualOverride=video;publish('detected');}
      return;
    }
    if(manualOverride===video)return;
    // Require two independent observations, avoiding a transient player label.
    if(candidate?.video!==video||candidate.src!==video.currentSrc){candidate={video,src:video.currentSrc};publish('detected');return;}
    // A paused ad is detected, but don't change audio until it is playing.
    if(video.paused)return;
    const original=video.muted;
    let changed=false;
    if(!original)try{video.muted=true;changed=video.muted===true;}catch{}
    session={video,src:video.currentSrc,changed};
    for(const event of ['ended','emptied','loadedmetadata'])video.addEventListener(event,reset);
    publish(video.muted?'muted':'detected');
  }
  function apply(prefs){
    prefs=prefs||{};
    enabled=prefs.enabled!==false&&prefs.primeVideoMuteAds===true&&![...(prefs.allowSites||[]),...(prefs.compatSites||[])].some(matches);
    if(enabled&&!suspended){if(interval===null)interval=setInterval(tick,500);tick();}
    else{if(interval!==null)clearInterval(interval);interval=null;reset();}
  }
  let currentPrefs,revision=0;
  window.addEventListener('pagehide',()=>{suspended=true;apply(currentPrefs);});
  window.addEventListener('pageshow',()=>{suspended=false;apply(currentPrefs);});
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local'&&changes.prefs){revision++;currentPrefs=changes.prefs.newValue;apply(currentPrefs);}
  });
  const initialRevision=revision;
  chrome.storage.local.get('prefs').then(({prefs})=>{if(initialRevision===revision){currentPrefs=prefs;apply(prefs);}}).catch(()=>{});
})();
