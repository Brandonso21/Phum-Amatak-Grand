// Detect a visible, explicit YouTube player-enforcement warning. Never remove
// the warning, impersonate a player, click its controls or manipulate playback.
(()=>{
  if(globalThis.__shieldBlockYoutubeRecovery)return;
  const host=location.hostname.toLowerCase();
  if(location.protocol!=='https:'||!(host==='youtube.com'||host.endsWith('.youtube.com')))return;
  const state=globalThis.__shieldBlockYoutubeRecovery={ready:false,blocked:false,phase:'monitoring'};
  const warningUI='ytd-enforcement-message-view-model,#enforcement-message,yt-playability-error-supported-renderers,.ytp-error,.ytp-error-content-wrap,#error-screen,#movie_player,ytd-player';
  const playerUI='#movie_player,.html5-video-player,ytd-player';
  const norm=s=>String(s||'').replace(/[\u2018\u2019]/g,"'").replace(/\s+/g,' ').trim();
  const text=el=>norm(el.innerText??el.textContent);
  const hostMatch=d=>host===d||host.endsWith('.'+d);
  function visible(el){
    if(!el?.getClientRects().length||el.closest('[hidden],[inert],[aria-hidden="true"]'))return false;
    const r=el.getBoundingClientRect(),style=getComputedStyle(el);
    return r.width>0&&r.height>0&&style.display!=='none'&&style.visibility!=='hidden'&&style.opacity!=='0';
  }
  function isWatch(){return /^\/(?:watch\/?$|live\/[^/]+|shorts\/[^/]+|embed\/[^/]+)/.test(location.pathname);}
  function hasPlayingVideo(){
    for(const player of document.querySelectorAll(playerUI)){
      if(!visible(player))continue;
      for(const v of player.querySelectorAll('video'))if(visible(v)&&!v.paused&&!v.ended&&v.readyState>=2&&v.currentTime>0)return true;
    }
    return false;
  }
  function explicitWarning(){
    if(!isWatch()||document.visibilityState==='hidden'||hasPlayingVideo())return false;
    for(const el of document.querySelectorAll(warningUI)){
      if(!visible(el))continue;
      const s=text(el);
      if(!s||s.length>5000)continue;
      const mention=/\bad[ -]?blockers?\b/i.test(s);
      const hard=/\b(?:video )?playback (?:is|has been) (?:blocked|disabled)\b/i.test(s);
      const enforcement=/\bad[ -]?blockers?\s+(?:violate|are not allowed|aren't allowed)\b/i.test(s);
      // Require the actual hard-block statement AND the visible native allow
      // control. Do not infer detection from buffering or a video title.
      if(!mention||!hard||!enforcement)continue;
      const control=[...el.querySelectorAll('button,[role="button"],a,yt-button-shape')].some(b=>visible(b)&&[text(b),norm(b.getAttribute('aria-label'))].some(x=>/^allow (?:youtube )?ads[.!]?$/i.test(x)));
      if(control)return true;
    }
    return false;
  }
  let prefs={},loaded=false,seenAt=null,recoveryRequested=false,route='',revision=0,requestGeneration=0;
  async function scan(){
    const current=location.pathname+location.search;
    if(current!==route){route=current;seenAt=null;recoveryRequested=false;requestGeneration++;state.phase='monitoring';}
    if(!loaded||document.visibilityState==='hidden')return;
    state.ready=true;const blocked=explicitWarning();
    if(!blocked){seenAt=null;state.blocked=false;state.phase='monitoring';return;}
    if(seenAt===null){seenAt=Date.now();state.blocked=false;state.phase='confirming';return;}
    if(Date.now()-seenAt<650)return;
    state.blocked=true;
    if(prefs.enabled===false||(prefs.allowSites||[]).some(hostMatch)){state.phase='paused';return;}
    if((prefs.compatSites||[]).some(hostMatch)){state.phase='compatibility';return;}
    if(prefs.youtubePlayerFirst===true){state.phase='player-first';return;}
    if(prefs.youtubeAutoRecovery===false||prefs.youtubeFilter===false){state.phase='blocked';return;}
    if(recoveryRequested)return;
    recoveryRequested=true;state.phase='recovering';const generation=++requestGeneration;
    try{
      const result=await chrome.runtime.sendMessage({type:'youtubePlaybackBlocked'});
      if(generation!==requestGeneration)return;
      state.phase=result?.ok?(result.reloaded?'reloading':result.reason||'blocked'):'error';
    }catch{if(generation===requestGeneration)state.phase='error';}
  }
  function apply(value){prefs=value||{};loaded=true;void scan();}
  chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.prefs){revision++;apply(changes.prefs.newValue);}});
  const initial=revision;
  chrome.storage.local.get('prefs').then(({prefs})=>{if(initial===revision)apply(prefs);}).catch(()=>{state.phase='error';});
  // A small, visibility-gated poll covers YouTube's single-page navigation and
  // dynamically replaced error UI without observing the entire busy live chat.
  setInterval(()=>{void scan();},1200);
  document.addEventListener('visibilitychange',()=>{void scan();});
})();
