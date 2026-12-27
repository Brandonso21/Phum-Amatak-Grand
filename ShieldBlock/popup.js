const $=id=>document.getElementById(id);
let activeTab,host='',view=null,busy=false,statusBusy=false,repairing=false,youtubeWarning=false,youtubePhase=null,youtubePage=null;
const isYouTube=()=>host==='youtube.com'||host.endsWith('.youtube.com');
$('version').textContent=chrome.runtime.getManifest().version;
const isNetflix=()=>host==='netflix.com'||host.endsWith('.netflix.com');
const isPrime=()=>['primevideo.com','amazon.com'].some(d=>host===d||host.endsWith('.'+d));
const isTwitch=()=>host==='twitch.tv'||host.endsWith('.twitch.tv');
const isAllowed=()=>view?.prefs?.allowSites?.some(s=>host===s||host.endsWith('.'+s));
const isCompat=()=>view?.prefs?.compatSites?.some(s=>host===s||host.endsWith('.'+s));
function renderStats(stats){
  $('tabCount').textContent=stats?.available&&stats.tab!==null?stats.tab.toLocaleString():'—';
  $('sessionCount').textContent=stats?.available?stats.total.toLocaleString():'—';
  $('lifetimeCount').textContent=stats?.available&&Number.isFinite(stats.lifetime)?stats.lifetime.toLocaleString():'—';
  $('statsNote').textContent=stats?.available?(stats.persistenceWarning?'Network matches · storage warning':stats.communityReady?'Network block-rule matches · live':'Network matches · community counts incomplete'):(stats?.reason||'Waiting for live counts');
}
function renderYoutubeRecovery(){
  const show=isYouTube(),ready=!!view?.prefs,enabled=view?.prefs?.enabled===true,allowed=!!isAllowed(),compat=!!isCompat();
  $('youtubeRecoveryPanel').hidden=!show;if(!show)return;
  $('youtubeAutoRecovery').checked=view?.prefs?.youtubeAutoRecovery!==false;
  $('youtubeAutoRecovery').disabled=!ready||busy;
  let note=view?.prefs?.youtubeFilter?'Player ad filtering is enabled. Confirmed remaining short ads can be accelerated and muted.':'Player ad filtering is off. Activate YouTube blocking to enable it.';
  if(!enabled)note='Global protection is paused. Enable it before changing YouTube settings.';
  else if(allowed)note='ShieldBlock is paused on YouTube. Activate YouTube blocking to remove the pause and reload.';
  else if(compat)note='YouTube compatibility is allowing some ads and disabling player filtering. Activate YouTube blocking instead.';
  else if(youtubeWarning){
    if(youtubePhase==='recovering'||youtubePhase==='reloading')note='Confirmed playback warning. Trying player-first filtering without pausing protection.';
    else if(view?.prefs?.youtubePlayerFirst)note='YouTube still reports a playback warning after player-first retry. Filtering remains on; no further automatic reload.';
    else note='Confirmed YouTube playback warning. Activate YouTube blocking to retry the updated engine.';
  }else if(view?.prefs?.youtubePlayerFirst)note='Player-first retry active. Player filtering remains on; three first-party ad API request paths may pass.';
  else if(youtubePhase==='error')note='Automatic retry could not finish. Activate YouTube blocking to retry manually.';
  $('youtubeRecoveryNote').textContent=note;
  const registered=view?.youtubeInfo?.registered;
  const diag=youtubePage?'Engine: '+(youtubePage.engineReady?'loaded':'not loaded')+' · '+Number(youtubePage.filteredFields||0)+' ad fields removed · '+Number(youtubePage.skipClicks||0)+' skip clicks · '+Number(youtubePage.youtubeShortenCount||0)+' shortening attempts':'Player not connected yet — reload YouTube.';
  $('youtubeDiagnostics').textContent=(registered===false&&view?.prefs?.youtubeFilter&&!allowed&&!compat?'Engine registration failed. ':'')+diag;

  $('youtubeCompat').hidden=allowed||compat;
  $('youtubePause').hidden=allowed;
  $('youtubeRestore').hidden=false;
  for(const id of ['youtubeCompat','youtubePause','youtubeRestore'])$(id).disabled=!ready||busy||!enabled;
  $('youtubeRestore').textContent='Activate YouTube blocking & reload';
}
function render(){
  const ready=!!view?.prefs, enabled=!!view?.prefs?.enabled, allowed=isAllowed();
  $('indicator').classList.toggle('on',ready&&enabled&&!allowed);
  $('state').textContent=!ready?'Protection unavailable':!enabled?'Protection paused':allowed?'Paused on this website':isCompat()?'Playback compatibility active':'Protection active';
  $('power').textContent=enabled?'Pause everywhere':'Enable protection';
  $('site').textContent=host||'No supported website on this tab';
  $('siteToggle').textContent=allowed?'Enable on this website':'Pause on this website';
  $('compat').textContent=isCompat()?'Disable playback compatibility':'Enable playback compatibility';
  $('compat').disabled=!ready||busy||!host||!enabled||allowed;
  $('blockAdRedirects').checked=view?.prefs?.blockAdRedirects!==false;
  $('blockAdRedirects').disabled=!ready||busy;
  if(view?.stats)renderStats(view.stats);
  $('skip').checked=view?.prefs?.autoSkip!==false;
  $('cosmeticFiltering').checked=view?.prefs?.cosmeticFiltering!==false;
  $('sourceCount').textContent=view?.filterInfo?.sourceFilters?.toLocaleString()??'—';
  $('cosmeticRulesCount').textContent=view?.filterInfo?.cosmeticTotal?.toLocaleString()??'—';
  $('readerCleanup').checked=view?.prefs?.readerCleanup===true;
  $('youtubeShortenAds').checked=view?.prefs?.youtubeShortenAds===true;
  $('youtubeFilter').checked=view?.prefs?.youtubeFilter===true;
  $('netflixFilter').checked=view?.prefs?.netflixFilter===true;
  $('netflixMuteAds').checked=view?.prefs?.netflixMuteAds===true;
  $('primeVideoFilter').checked=view?.prefs?.primeVideoFilter===true;
  $('primeVideoMuteAds').checked=view?.prefs?.primeVideoMuteAds===true;
  $('twitchAdvanced').checked=view?.prefs?.twitchAdvanced===true;
  $('count').textContent=view?.filterInfo?.total?.toLocaleString()??'—';
  $('updated').textContent=view?.filterInfo?.updated?new Date(view.filterInfo.updated).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}):'—';
  $('source').textContent=busy?'Applying changes…':'EasyList + EasyPrivacy • checks daily';
  const error=view?.error||(isTwitch()?view?.twitchInfo?.error:isYouTube()?view?.youtubeInfo?.error:isNetflix()?view?.netflixInfo?.error:null)||view?.filterInfo?.error;
  $('error').textContent=error||'';$('error').hidden=!error;
  $('power').disabled=!ready||busy;
  $('siteToggle').disabled=!ready||busy||!host||!enabled;
  $('skip').disabled=!ready||busy;
  $('cosmeticFiltering').disabled=!ready||busy;
  $('readerCleanup').disabled=!ready||busy;
  $('youtubeShortenAds').disabled=!ready||busy;
  $('youtubeFilter').disabled=!ready||busy;
  $('netflixFilter').disabled=!ready||busy;
  $('netflixMuteAds').disabled=!ready||busy;
  $('primeVideoFilter').disabled=!ready||busy;
  $('primeVideoMuteAds').disabled=!ready||busy;
  $('twitchAdvanced').disabled=!ready||busy;
  $('repair').disabled=!host||repairing||busy;
  $('repair').textContent=repairing?'Repairing this page…':'Fix protection on this page';
  $('refresh').disabled=!ready||busy;
  $('refresh').textContent=busy?'Please wait…':'Check for new filters';
  $('reload').disabled=busy||!host;
  renderYoutubeRecovery();
}
async function pageStatus(){
  const el=$('pageStatus');
  if(!host||activeTab?.id===undefined){el.hidden=true;$('cosmeticCount').textContent='—';return;}
  if(statusBusy)return;
  statusBusy=true;el.hidden=false;
  try{
    const status=await chrome.tabs.sendMessage(activeTab.id,{type:'shieldblock-page-status'});
    if(!status?.initialized||status.version!==chrome.runtime.getManifest().version)throw new Error('Page not ready');
    youtubeWarning=status.youtubeWarning===true;youtubePhase=status.youtubeRecoveryPhase||null;youtubePage=status;renderYoutubeRecovery();
    $('cosmeticCount').textContent=status.cosmeticReady&&status.cosmeticActive?Number(status.cosmeticHidden||0).toLocaleString():'—';
    let message=status.active?(status.compat?'Playback compatibility enabled':'Page protection connected'):'Page protection paused';
    if(status.active&&!status.compat&&status.popupCleanup){
      message+=status.popupDismissAttempts?' · '+status.popupDismissAttempts+' popup dismissal attempt'+(status.popupDismissAttempts===1?'':'s'):' · Popup cleanup ready';
    }
    if(status.active&&!status.compat&&status.streaming){
      message+=status.autoSkip?(status.skipClicks?' · '+status.skipClicks+' ad skip click'+(status.skipClicks===1?'':'s'):' · Skip monitor ready'):' · Auto-skip off';
    }
    if(status.active&&status.youtube&&status.youtubeFilter){
      message+=status.engineReady?' · Player filter ready'+(status.filteredFields?' ('+status.filteredFields+' ad fields removed)':''):' · Reload YouTube to start player filter';
    }
    if(status.active&&!status.compat&&status.youtube&&view?.prefs?.youtubeShortenAds===true){
      message+=status.youtubeShortenState==='shortening'?' · Shortening detected ad':status.youtubeShortenCount?' · '+status.youtubeShortenCount+' shortening attempt'+(status.youtubeShortenCount===1?'':'s'):status.youtubeShortenState?' · Ad shortener ready':' · Reload to start ad shortener';
    }
    if(status.active&&status.twitch&&status.twitchAdvanced){
      message+=status.twitchEngine?' · Twitch engine loaded'+(status.twitchState==='handling'?' · Handling an ad break':''):' · Reload Twitch to start video filter';
    }
    if(status.active&&!status.compat&&status.netflix){
      if(status.netflixFilter)message+=status.netflixEngine?' · Netflix filter ready'+(status.netflixFiltered?' ('+status.netflixFiltered+' ad payloads filtered)':''):' · Reload Netflix to start video filter';
      if(view?.prefs?.netflixMuteAds===true)message+=status.netflixMuteState==='muted'?' · Detected commercial muted':status.netflixMuteState==='ad-detected'?' · Commercial detected':status.netflixMuteState?' · Ad mute monitor ready':' · Reload to start ad mute monitor';
    }
    if(status.active&&!status.compat&&status.primeVideo){
      if(view?.prefs?.primeVideoFilter===true)message+=' · Prime ad-request filter enabled';
      if(view?.prefs?.primeVideoMuteAds===true)message+=status.primeVideoMuteState==='muted'?' · Prime commercial muted':status.primeVideoMuteState==='detected'?' · Prime commercial detected':status.primeVideoMuteState==='ready'?' · Prime mute monitor ready':' · Reload to start Prime mute monitor';
    }
    if(youtubeWarning)message+=' · YouTube playback warning detected';
    el.textContent=message;el.classList.toggle('warn',Boolean(youtubeWarning||status.active&&((status.youtube&&status.youtubeFilter&&!status.engineReady)||(status.twitch&&status.twitchAdvanced&&!status.twitchEngine)||(status.netflix&&status.netflixFilter&&!status.netflixEngine))));

  }catch{
    $('cosmeticCount').textContent='—';youtubeWarning=false;youtubePhase=null;youtubePage=null;renderYoutubeRecovery();
    el.textContent='Page not connected. Click Fix protection on this page or reload.';
    el.classList.add('warn');
  }finally{statusBusy=false;}
}
async function repairPage(){
  if(!host||activeTab?.id===undefined||repairing)return;
  if(isYouTube()&&view?.prefs?.enabled===true)return call('youtubePlaybackMode',{mode:'restore'});
  repairing=true;render();
  const target={tabId:activeTab.id};
  const el=$('pageStatus');el.hidden=false;el.textContent='Reconnecting protection…';
  try{
    if(isTwitch()&&view?.prefs?.enabled!==false&&view?.prefs?.twitchAdvanced===true&&!isAllowed()&&!isCompat()){
      // Twitch's player worker already exists. Re-register and reload instead
      // of injecting its worker hook too late or duplicating an engine.
      const result=await chrome.runtime.sendMessage({type:'repairTwitch'});
      if(!result?.ok||!result.twitchInfo?.registered)throw new Error(result?.twitchInfo?.error||'Twitch video filtering could not start.');
      await chrome.tabs.reload(activeTab.id);window.close();return;
    }
    if(isYouTube()&&view?.prefs?.enabled!==false&&view?.prefs?.youtubeFilter===true&&!isAllowed()&&!isCompat()){
      const result=await chrome.runtime.sendMessage({type:'repairYoutube'});
      if(!result?.ok||!result.youtubeInfo?.registered)throw new Error(result?.youtubeInfo?.error||'YouTube player filtering could not start.');
      await chrome.tabs.reload(activeTab.id);window.close();return;
    }
    if(isNetflix()&&view?.prefs?.enabled!==false&&view?.prefs?.netflixFilter===true&&!isAllowed()&&!isCompat()){
      const result=await chrome.runtime.sendMessage({type:'repairNetflix'});
      if(!result?.ok||!result.netflixInfo?.registered)throw new Error(result?.netflixInfo?.error||'Netflix video filtering could not start.');
      await chrome.tabs.reload(activeTab.id);window.close();return;
    }
    let current;
    try{current=await chrome.tabs.sendMessage(activeTab.id,{type:'shieldblock-page-status'});}catch{}
    if(!current?.initialized||current.version!==chrome.runtime.getManifest().version){
      await chrome.scripting.insertCSS({target,files:['content.css','cosmetic.css']});
      await chrome.scripting.executeScript({target,files:['content.js','reader-cleanup.js','cosmetic.js'],world:'ISOLATED'});
    }
    if(isYouTube()||isNetflix()||isPrime()){await chrome.tabs.reload(activeTab.id);window.close();return;}
    await pageStatus();
  }catch(e){el.textContent='Repair could not run. Check extension site access and reload the webpage.';el.classList.add('warn');}
  finally{repairing=false;render();}
}
async function call(type,extra={}){
  busy=true;render();
  try{
    const result=await chrome.runtime.sendMessage({type,tabId:activeTab?.id,...extra});
    if(!result?.ok)throw new Error(result?.error||'Extension did not respond.');
    view=result;
    if(type==='youtubePlaybackMode'){window.close();return;}
    if((type==='compat'||(isYouTube()&&['site','youtubeFilter','youtubeAutoRecovery'].includes(type)))&&activeTab?.id!==undefined){await chrome.tabs.reload(activeTab.id);window.close();return;}
  }catch(e){view={...view,error:e.message};}
  busy=false;render();pageStatus();
}
$('youtubeAutoRecovery').onchange=()=>call('youtubeAutoRecovery',{enabled:$('youtubeAutoRecovery').checked});
$('youtubeCompat').onclick=()=>call('youtubePlaybackMode',{mode:'compat'});
$('youtubePause').onclick=()=>call('youtubePlaybackMode',{mode:'pause'});
$('youtubeRestore').onclick=()=>call('youtubePlaybackMode',{mode:'restore'});
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local'&&changes.prefs&&view){view={...view,prefs:changes.prefs.newValue};render();}
});
$('power').onclick=()=>call('global',{enabled:!view.prefs.enabled});
$('siteToggle').onclick=()=>call('site',{host});
$('compat').onclick=()=>call('compat',{host});
$('skip').onchange=()=>call('autoSkip',{enabled:$('skip').checked});
$('blockAdRedirects').onchange=()=>call('blockAdRedirects',{enabled:$('blockAdRedirects').checked});
$('cosmeticFiltering').onchange=()=>call('cosmeticFiltering',{enabled:$('cosmeticFiltering').checked});
$('readerCleanup').onchange=()=>call('readerCleanup',{enabled:$('readerCleanup').checked});
$('youtubeShortenAds').onchange=()=>call('youtubeShortenAds',{enabled:$('youtubeShortenAds').checked});
$('youtubeFilter').onchange=()=>call('youtubeFilter',{enabled:$('youtubeFilter').checked});
$('netflixFilter').onchange=()=>call('netflixFilter',{enabled:$('netflixFilter').checked});
$('netflixMuteAds').onchange=()=>call('netflixMuteAds',{enabled:$('netflixMuteAds').checked});
$('primeVideoFilter').onchange=()=>call('primeVideoFilter',{enabled:$('primeVideoFilter').checked});
$('primeVideoMuteAds').onchange=()=>call('primeVideoMuteAds',{enabled:$('primeVideoMuteAds').checked});
$('twitchAdvanced').onchange=()=>call('twitchAdvanced',{enabled:$('twitchAdvanced').checked});
$('repair').onclick=repairPage;
$('refresh').onclick=()=>call('refresh');
$('reload').onclick=()=>{if(activeTab?.id!==undefined)chrome.tabs.reload(activeTab.id).then(()=>window.close());};
(async()=>{try{[activeTab]=await chrome.tabs.query({active:true,currentWindow:true});const u=new URL(activeTab.url);if(['http:','https:'].includes(u.protocol))host=u.hostname.toLowerCase().replace(/^www\./,'');}catch{}await call('status');setInterval(()=>{if(document.hidden)return;pageStatus();if(!busy)chrome.runtime.sendMessage({type:'stats',tabId:activeTab?.id}).then(r=>{if(r?.ok){if(view)view.stats=r.stats;renderStats(r.stats);}}).catch(()=>{});},1500);})();

function openDashboard(){chrome.runtime.openOptionsPage().catch(e=>{ $('error').hidden=false;$('error').textContent=e.message; });}
$('openDashboard').onclick=openDashboard;$('dashboardLink').onclick=openDashboard;
