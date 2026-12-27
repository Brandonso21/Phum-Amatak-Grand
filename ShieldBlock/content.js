// CSS removal of ad containers plus clicking a native, visible Skip Ad control.
// No DRM changes, stream replacement, proxies, video seeking, or login/token access.
(()=>{
  if(globalThis.__shieldBlockContentRunning)return;
  globalThis.__shieldBlockContentRunning=true;
  const host=location.hostname.toLowerCase();
  const match=d=>host===d||host.endsWith('.'+d);
  const youtube=match('youtube.com'),netflix=match('netflix.com'),twitch=match('twitch.tv'),primeVideo=match('primevideo.com')||match('amazon.com');
  const streamingDomains=[
    'youtube.com','youtu.be','twitch.tv','kick.com','netflix.com','hulu.com',
    'primevideo.com','amazon.com','disneyplus.com','peacocktv.com','paramountplus.com','max.com','hbomax.com',
    'tubitv.com','tubi.tv','pluto.tv','crunchyroll.com','dailymotion.com','rumble.com','vimeo.com',
    'therokuchannel.roku.com','plex.tv','fubo.tv','sling.com','tv.apple.com','espn.com','cbssports.com',
    'nbcsports.com','distro.tv','stirr.com','watch.nba.com','nfl.com','bigolive.tv','trovo.live',
    'facebook.com','instagram.com','tiktok.com','x.com'
  ];
  const streaming=streamingDomains.some(match);
  const sites=['twitch.tv','kick.com','hulu.com','pluto.tv','dailymotion.com','rumble.com'];
  let active=false,skip=false,compat=false,youtubeFilter=false,twitchAdvanced=false,netflixFilter=false,observer,scheduled=false,lastSkip=0,interval,skipClicks=0,initialized=false;
  let clicked=new WeakMap();
  const skipLabel=/^(?:skip (?:this )?(?:ad|ads|advertisement|advertisements|commercial|commercials))\s*[.!]?$/i;
  function visible(el){
    if(!el||el.disabled||el.getAttribute('aria-disabled')==='true'||!el.getClientRects().length||el.closest('[hidden],[inert],[aria-hidden="true"]'))return false;
    const rect=el.getBoundingClientRect();if(rect.width<=0||rect.height<=0)return false;
    const css=getComputedStyle(el);return css.visibility!=='hidden'&&css.display!=='none'&&css.opacity!=='0';
  }
  function clickOnce(button){
    if(!visible(button)||getComputedStyle(button).pointerEvents==='none'||button.closest('[hidden],[inert]')||Date.now()-(clicked.get(button)||0)<900)return false;
    const rect=button.getBoundingClientRect();
    const x=(rect.left+rect.right)/2,y=(rect.top+rect.bottom)/2;
    if(x<0||y<0||x>=window.innerWidth||y>=window.innerHeight)return false;
    const hit=document.elementFromPoint(x,y);
    if(!hit||!button.contains(hit))return false;
    clicked.set(button,Date.now());lastSkip=Date.now();button.click();skipClicks++;return true;
  }
  const YT_SKIP_SELECTORS=[
    '.ytp-ad-skip-button-modern','.ytp-ad-skip-button','.ytp-skip-ad-button',
    '.videoAdUiSkipButton','.ytp-ad-skip-ad-slot button',
    '[class*="ytp-ad-skip"] button','[class*="ytp-skip-ad"] button',
    'button[class*="ytp-ad-skip"]','button[class*="ytp-skip-ad"]',
    '[role="button"][class*="ytp-ad-skip"]','[role="button"][class*="ytp-skip-ad"]'
  ].join(',');
  const YT_AD_UI=[
    '.ytp-ad-player-overlay','.ytp-ad-player-overlay-instream-info',
    '.ytp-ad-action-interstitial','.ytp-ad-text','.ytp-ad-badge',
    '.ytp-ad-simple-ad-badge','.ytp-ad-preview-container','.ytp-ad-skip-ad-slot',
    '.ytp-ad-player-overlay-skip-or-preview','.ytp-ad-skip-button-container',
    '.ytp-ad-skip-button-slot','.ytp-visit-advertiser-link'
  ].join(',');
  const ytSkipLabel=/^skip(?: (?:this )?(?:ad|ads|advertisement|advertisements|video ad))?[.!]?$/i;
  const labelFor=el=>[el.getAttribute('aria-label'),el.getAttribute('title'),el.innerText,el.textContent].filter(Boolean).map(s=>String(s).replace(/\s+/g,' ').trim());
  function interactive(el){
    return el.matches('button,[role="button"],input[type="button"]');
  }
  function skipYouTube(){
    // Recognize a dedicated skip control even during DOM replacement or a
    // delayed/missing ad-showing class on the surrounding player.
    for(const node of document.querySelectorAll(YT_SKIP_SELECTORS)){
      const control=interactive(node)?node:node.querySelector('button,[role="button"],input[type="button"]');
      if(!control||!control.closest('#movie_player,.html5-video-player,ytd-player,.ytp-ad-module'))continue;
      if(labelFor(control).some(s=>/skip (?:intro|recap)|next video|subscribe|learn more|skip (?:in|after) \d/i.test(s)))continue;
      if(clickOnce(control))return true;
    }
    // YouTube may replace the button or remove ad-showing during an ad end
    // card. A visible dedicated ad-skip control is sufficient evidence.
    const players=[...document.querySelectorAll('#movie_player,.html5-video-player,ytd-player')].filter(visible);
    for(const player of players){
      const adState=player.classList.contains('ad-showing')||player.classList.contains('ad-interrupting')
        ||[...player.querySelectorAll(YT_AD_UI)].some(visible);
      if(!adState)continue;
      // New player variants show a plain "Skip" button rather than "Skip ad".
      // Only allow that short label within a confirmed ad player.
      for(const control of player.querySelectorAll('button,[role="button"],input[type="button"]')){
        if(!labelFor(control).some(s=>ytSkipLabel.test(s)))continue;
        if(control.closest('a,[role="link"],[role="dialog"],[role="navigation"]'))continue;
        if(clickOnce(control))return true;
      }
    }
    return false;
  }
  function skipAd(){
    if(!active||compat||!skip||Date.now()-lastSkip<(youtube?200:500))return;
    if(youtube){skipYouTube();return;}
    // A narrowly scoped fallback for streaming services: only an explicitly
    // labeled ad-skip button in a player that contains a visible video.
    // Never click generic Skip, Skip intro, next episode, links or chat controls.
    for(const video of document.querySelectorAll('video')){
      if(!visible(video)||video.ended)continue;
      let scope=video.parentElement;
      for(let depth=0;scope&&depth<6&&scope!==document.body&&scope!==document.documentElement;depth++,scope=scope.parentElement){
        const buttons=scope.querySelectorAll('button,[role="button"]');
        // Don't walk large page containers (e.g. chat and navigation).
        if(buttons.length>80)break;
        for(const b of buttons){
          const label=(b.getAttribute('aria-label')||b.textContent||'').replace(/\s+/g,' ').trim();
          if(!skipLabel.test(label))continue;
          if(b.closest('a,[role="link"],[role="log"],[role="navigation"],[role="dialog"],[data-a-target="chat-line-message"],[data-testid="chat-message"]'))continue;
          // Require a native button or a specific player-owned control.
          if(b.tagName!=='BUTTON'&&!b.classList.contains('ima-skip-button')&&!b.classList.contains('vjs-skip-button'))continue;
          const rect=video.getBoundingClientRect(), br=b.getBoundingClientRect();
          if(br.right<rect.left||br.left>rect.right||br.bottom<rect.top||br.top>rect.bottom)continue;
          if(clickOnce(b))return;
        }
      }
    }
  }
  function sync(){
    const root=document.documentElement;if(!root)return;
    root.toggleAttribute('data-shieldblock-on',active&&!compat);
    root.toggleAttribute('data-shieldblock-compat',active&&compat);
    root.toggleAttribute('data-shieldblock-youtube',youtube);
    root.toggleAttribute('data-shieldblock-youtube-filter',active&&!compat&&youtube&&youtubeFilter);
    root.toggleAttribute('data-shieldblock-youtube-filter-disabled',youtube&&(!active||compat||!youtubeFilter));
    root.toggleAttribute('data-shieldblock-netflix',netflix);
    root.toggleAttribute('data-shieldblock-netflix-filter-disabled',netflix&&(!active||compat||!netflixFilter));
    root.toggleAttribute('data-shieldblock-streaming',streaming);
    const site=sites.find(match);
    if(site)root.setAttribute('data-shieldblock-site',site);
    if(active&&skip&&!compat){
      if(!observer){
        observer=new MutationObserver(records=>{
          // Generic pages only rescan when a video is inserted or removed;
          // normal DOM animation and article updates don't wake the monitor.
          if(!streaming&&records&&!records.some(record=>[...record.addedNodes,...record.removedNodes].some(node=>node.nodeType===1&&(node.matches('video')||node.querySelector('video')))))return;
          if(!scheduled){scheduled=true;requestAnimationFrame(()=>{scheduled=false;syncMonitor();});}
        });
        // Ordinary sites watch added/removed children only. Streaming sites
        // also need changes to the player and skip-button state.
        observer.observe(root,streaming?{childList:true,subtree:true,characterData:youtube,attributes:true,attributeFilter:['class','disabled','aria-disabled','aria-label','hidden']}:{childList:true,subtree:true});
      }
      syncMonitor();
    }else{observer?.disconnect();observer=undefined;if(interval){clearInterval(interval);interval=undefined;}}
  }
  function syncMonitor(){
    if(!active||!skip||compat)return;
    // Only pages with a video or YouTube's ad end-card mechanism need polling.
    const videoPresent=youtube||!!document.querySelector('video');
    if(videoPresent){
      if(!interval)interval=setInterval(skipAd,youtube?300:1200);
      skipAd();
    }else if(interval){clearInterval(interval);interval=undefined;}
  }
  function apply(prefs){
    prefs=prefs||{};initialized=true;
    active=prefs.enabled!==false&&!(prefs.allowSites||[]).some(s=>match(s));
    compat=(prefs.compatSites||[]).some(s=>match(s));
    skip=prefs.autoSkip!==false;
    youtubeFilter=prefs.youtubeFilter===true&&!compat;
    twitchAdvanced=prefs.twitchAdvanced===true&&!compat;
    netflixFilter=prefs.netflixFilter===true&&!compat;
    if(document.documentElement)sync();else document.addEventListener('DOMContentLoaded',sync,{once:true});
  }
  chrome.runtime.onMessage.addListener((message,sender,respond)=>{
    if(message?.type!=='shieldblock-page-status'||sender.id!==chrome.runtime.id)return false;
    const root=document.documentElement;
    respond({initialized,version:chrome.runtime.getManifest().version,active,compat,autoSkip:skip&&!compat,streaming:streaming||!!document.querySelector('video'),youtube,skipClicks,lastSkip,
      cosmeticReady:globalThis.__shieldBlockCosmeticState?.ready??false,cosmeticActive:globalThis.__shieldBlockCosmeticState?.active??false,cosmeticHidden:globalThis.__shieldBlockCosmeticState?.hidden??0,
      popupCleanup:globalThis.__shieldBlockPopupState?.active??false,popupDismissAttempts:globalThis.__shieldBlockPopupState?.attempts??0,
      youtubeWarning:youtube&&globalThis.__shieldBlockYoutubeRecovery?.blocked===true,youtubeRecoveryPhase:youtube?(globalThis.__shieldBlockYoutubeRecovery?.phase||null):null,
      youtubeFilter,engineReady:root?.getAttribute?.('data-shieldblock-youtube-engine')==='ready',
      filteredFields:Number(root?.getAttribute?.('data-shieldblock-youtube-filter-count')||0),
      youtubeShortenState:root?.getAttribute?.('data-shieldblock-youtube-shorten-state')||null,
      youtubeShortenCount:Number(root?.getAttribute?.('data-shieldblock-youtube-shorten-count')||0),
      netflix,netflixFilter,netflixEngine:root?.getAttribute?.('data-shieldblock-netflix-engine')==='ready',
      netflixFiltered:Number(root?.getAttribute?.('data-shieldblock-netflix-filter-count')||0),
      netflixMuteState:root?.getAttribute?.('data-shieldblock-netflix-mute-state')||null,
      netflixMuteCount:Number(root?.getAttribute?.('data-shieldblock-netflix-mute-count')||0),
      primeVideo,primeVideoMuteState:root?.getAttribute?.('data-shieldblock-prime-mute-state')||null,
      twitch,twitchAdvanced,twitchEngine:root?.getAttribute?.('data-shieldblock-twitch-engine')||null,
      twitchState:root?.getAttribute?.('data-shieldblock-twitch-state')||null,
      twitchBreaks:Number(root?.getAttribute?.('data-shieldblock-twitch-breaks')||0)});
    return false;
  });
  let prefsRevision=0;
  chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.prefs){prefsRevision++;apply(changes.prefs.newValue);}});
  const initialRevision=prefsRevision;
  chrome.storage.local.get('prefs').then(({prefs})=>{if(prefsRevision===initialRevision)apply(prefs);}).catch(()=>{});
})();
