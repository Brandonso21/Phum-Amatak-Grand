// Shorten a positively detected, short YouTube video ad by temporarily raising
// the HTML5 playback rate. Does not seek or change network/account state.
(()=>{
  if(globalThis.__shieldBlockYoutubeShortenRunning)return;
  globalThis.__shieldBlockYoutubeShortenRunning=true;
  const host=location.hostname.toLowerCase();
  if(host!=='youtube.com'&&!host.endsWith('.youtube.com'))return;
  let enabled=false,autoSkip=true,interval=null,observer=null,candidate=null,session=null,finished=null,attempts=0;
  const AD_UI=[
    '.ytp-ad-player-overlay','.ytp-ad-player-overlay-layout',
    '.ytp-ad-player-overlay-instream-info','.ytp-ad-action-interstitial',
    '.ytp-ad-preview-container','.ytp-ad-preview-text','.ytp-ad-text',
    '.ytp-ad-badge','.ytp-ad-simple-ad-badge','.ytp-ad-advertiser-info',
    '.ytp-ad-skip-ad-slot','.ytp-ad-player-overlay-skip-or-preview'
  ].join(',');
  const SKIP='.ytp-ad-skip-button-modern,.ytp-ad-skip-button,.ytp-skip-ad-button,.videoAdUiSkipButton,.ytp-ad-skip-ad-slot button,[class*="ytp-ad-skip"] button';
  function usableSkip(node){
    const el=node.matches('button,[role="button"],input[type="button"]')?node:node.querySelector('button,[role="button"],input[type="button"]');
    if(!visible(el)||el.disabled||el.getAttribute('aria-disabled')==='true'||getComputedStyle(el).pointerEvents==='none')return false;
    const label=[el.getAttribute('aria-label'),el.textContent].filter(Boolean).join(' ');
    return !/skip (?:in|after)\s*\d|skip intro|skip recap/i.test(label);
  }
  function visible(el){
    if(!el||!el.getClientRects().length)return false;
    const rect=el.getBoundingClientRect(),style=getComputedStyle(el);
    return rect.width>0&&rect.height>0&&style.visibility!=='hidden'&&style.display!=='none'&&style.opacity!=='0';
  }
  function mark(state){
    const root=document.documentElement;
    root?.setAttribute('data-shieldblock-youtube-shorten-state',state);
    root?.setAttribute('data-shieldblock-youtube-shorten-count',String(attempts));
  }
  function identify(){
    for(const player of document.querySelectorAll('#movie_player.html5-video-player,.html5-video-player')){
      if(!visible(player)||!(player.classList.contains('ad-showing')||player.classList.contains('ad-interrupting')))continue;
      // Require TWO independent signs of a video-ad break, not a generic
      // sponsored card elsewhere on the page or a short normal video.
      if(![...player.querySelectorAll(AD_UI)].some(visible))continue;
      if(autoSkip&&[...player.querySelectorAll(SKIP)].some(usableSkip))return null;
      const video=player.querySelector('video.html5-main-video')||player.querySelector('video');
      if(!visible(video)||video.paused||video.ended||video.readyState<2)continue;
      const duration=video.duration,src=video.currentSrc||video.src;
      if(!src||!Number.isFinite(duration)||duration<1||duration>180||!Number.isFinite(video.currentTime)||video.currentTime>=duration)continue;
      return {player,video,src,duration};
    }
    return null;
  }
  const matches=(a,b)=>!!a&&!!b&&a.player===b.player&&a.video===b.video&&a.src===b.src&&Math.abs(a.duration-b.duration)<0.3;
  function restore(){
    if(!session)return;
    const s=session;session=null;
    s.video.removeEventListener('durationchange',tick);
    s.video.removeEventListener('loadedmetadata',tick);
    s.video.removeEventListener('emptied',tick);
    s.video.removeEventListener('ended',tick);
    try{if(s.appliedRate&&Math.abs(s.video.playbackRate-s.appliedRate)<0.01)s.video.playbackRate=s.originalRate;}catch{}
    try{if(s.didMute&&s.video.muted)s.video.muted=s.originalMuted;}catch{}
    finished=s;
  }
  function start(ad){
    const video=ad.video;
    const originalRate=video.playbackRate,originalMuted=video.muted;
    let appliedRate=0,didMute=false;
    // Chrome and player constraints may reject the highest speed; fall back.
    for(const rate of [16,8,4]){
      if(rate<=originalRate)continue;
      try{video.playbackRate=rate;if(Math.abs(video.playbackRate-rate)<0.01){appliedRate=rate;break;}}catch{}
    }
    if(!appliedRate)return false;
    try{if(!originalMuted){video.muted=true;didMute=video.muted===true;}}catch{}
    session={...ad,originalRate,originalMuted,appliedRate,didMute,started:Date.now()};
    for(const event of ['durationchange','loadedmetadata','emptied','ended'])video.addEventListener(event,tick);
    attempts++;mark('shortening');
    return true;
  }
  function tick(){
    if(!enabled){restore();candidate=null;finished=null;mark('off');return;}
    const ad=identify();
    if(session){
      // Restore when the ad ends, the player swaps video, the user pauses,
      // a native Skip button appears, or the safety time limit is reached.
      if(!matches(session,ad)||Date.now()-session.started>30000){
        restore();candidate=null;mark(ad?'waiting':'ready');return;
      }
      // If the player/user overrides the applied rate, respect that choice.
      if(Math.abs(session.video.playbackRate-session.appliedRate)>0.01){
        restore();candidate=null;mark('waiting');return;
      }
      mark('shortening');return;
    }
    if(!ad){candidate=null;finished=null;mark('ready');return;}
    if(matches(finished,ad)){mark('waiting');return;}
    if(!matches(candidate,ad)){candidate={...ad,seen:Date.now()};mark('detected');return;}
    // Require a stable source/duration for at least 200ms before changing it.
    if(Date.now()-candidate.seen>=200){if(!start(ad)){finished=ad;mark('waiting');}}
  }
  function apply(prefs){
    prefs=prefs||{};
    enabled=prefs.enabled!==false&&prefs.youtubeShortenAds===true&&![...(prefs.allowSites||[]),...(prefs.compatSites||[])].some(d=>host===d||host.endsWith('.'+d));
    autoSkip=prefs.autoSkip!==false;
    if(enabled){
      if(interval===null)interval=setInterval(tick,200);
      if(!observer&&document.documentElement){
        let lastObserved=0;
        observer=new MutationObserver(()=>{const now=Date.now();if(now-lastObserved>=100){lastObserved=now;tick();}});
        observer.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden','aria-disabled']});
      }
      tick();
    }else{
      if(interval!==null){clearInterval(interval);interval=null;}
      observer?.disconnect();observer=null;tick();
    }
  }
  window.addEventListener('pagehide',restore);
  let prefsRevision=0;
  chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.prefs){prefsRevision++;apply(changes.prefs.newValue);}});
  const initialRevision=prefsRevision;
  chrome.storage.local.get('prefs').then(({prefs})=>{if(prefsRevision===initialRevision)apply(prefs);}).catch(()=>{});
})();
