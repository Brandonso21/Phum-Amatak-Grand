// Runs after the packaged Purple MAIN-world bundle. This marker means the
// browser injected the engine, not that a particular ad was blocked.
(()=>{
  if(!(location.hostname==='twitch.tv'||location.hostname.endsWith('.twitch.tv')))return;
  function mark(){
    if(!document.documentElement)return false;
    document.documentElement.setAttribute('data-shieldblock-twitch-engine','2.10.0');
    window.postMessage({type:'shieldblockTwitchEngineLoaded',version:'2.10.0'},location.origin);
    return true;
  }
  if(!mark()){
    const observer=new MutationObserver(()=>{if(mark())observer.disconnect();});
    observer.observe(document,{childList:true});
  }
})();
