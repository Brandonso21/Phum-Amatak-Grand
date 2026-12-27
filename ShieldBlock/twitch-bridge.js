// ShieldBlock settings bridge for the bundled Purple Twitch MAIN-world engine.
// No stream URLs, account headers, diagnostics, or backup sessions are read,
// stored, or forwarded by this bridge. Only preferences and a boolean local
// ad-state marker are shared with the page.
(()=>{
  if(globalThis.__shieldBlockTwitchBridgeRunning)return;
  globalThis.__shieldBlockTwitchBridgeRunning=true;
  const host=location.hostname.toLowerCase();
  if(host!=='twitch.tv'&&!host.endsWith('.twitch.tv'))return;
  let prefs=null,lastPath='',lastState=false,breaks=0,engineSeen=false;
  const allowed=()=>![...(prefs?.allowSites||[]),...(prefs?.compatSites||[])].some(d=>host===d||host.endsWith('.'+d));
  const enabled=()=>prefs!==null&&prefs.enabled!==false&&prefs.twitchAdvanced===true&&allowed();
  const channel=()=>{const part=location.pathname.split('/').filter(Boolean)[0]||'';return /^[a-zA-Z0-9_]{1,25}$/.test(part)?part.toLowerCase():'';};
  const privacy={diagnostics:false,debug:false,keepBackupSessions:false,toggleProxy:false,proxyUrl:''};
  function settings(){
    if(enabled())return {...privacy,whitelist:[],backgroundResume:false,restartStuckPlayer:false};
    // An already-loaded engine cannot be un-injected. Ask it to stop acting
    // on this channel, disable additional filters/recovery, and require a reload
    // to completely remove hooks. Background registration handles future pages.
    return {...privacy,whitelist:channel()?[channel()]:[],blockCsai:false,
      forcePopoutToken:false,embedPageToken:false,embedPageTokenLoggedIn:false,
      backupPlayerTypes:[],lowQualityFallback:false,stripFallback:false,
      prewarmBackups:false,prewarmAtLoad:false,stripAdMarkers:false,
      stripAdSlotMarkers:false,scrubAdUrls:false,anonymousAutoplay:false,
      archiveFallback:false,reloadAfterAd:false,pausePlayOnBreaks:false,
      widenBufferRemovals:false,jumpBufferGaps:false,decoderNudge:false,
      postBreakWedge:false,driftCatchUp:false,vodAdBlock:false,hideAdOverlays:false,
      maskHooks:false,guardWorker:false,resumePausedPlayer:false,
      backgroundResume:false,restartStuckPlayer:false,restartAfterBlank:false};
  }
  function send(){
    if(prefs===null||(!engineSeen&&!document.documentElement?.hasAttribute('data-shieldblock-twitch-engine')))return;
    try{window.postMessage({type:'setSettings',value:settings()},location.origin);}catch{}
  }
  function mark(state){
    const root=document.documentElement;if(!root)return;
    root.setAttribute('data-shieldblock-twitch-state',state);
    root.setAttribute('data-shieldblock-twitch-breaks',String(breaks));
  }
  function apply(value){
    prefs=value||{};
    if(!enabled()){lastState=false;mark('paused');}
    else mark(lastState?'handling':'idle');
    send();
  }
  window.addEventListener('message',event=>{
    if(event.source!==window||event.origin!==location.origin||!event.data)return;
    const {type,value}=event.data;
    if(type==='getSettings'||type==='shieldblockTwitchEngineLoaded'){engineSeen=true;send();}
    else if(type==='adState'&&enabled()&&typeof value==='boolean'){
      if(value&&!lastState)breaks++;
      lastState=value;mark(value?'handling':'idle');
    }
  });
  chrome.storage.local.get('prefs').then(({prefs})=>apply(prefs)).catch(()=>{});
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local'&&changes.prefs)apply(changes.prefs.newValue);
  });
  document.addEventListener('DOMContentLoaded',send,{once:true});
  // Twitch uses SPA navigation; refresh the disabled whitelist if the user
  // navigates after turning off the engine but before reloading.
  lastPath=location.pathname;
  setInterval(()=>{if(lastPath!==location.pathname){lastPath=location.pathname;lastState=false;mark(enabled()?'idle':'paused');send();}},1500);
})();
