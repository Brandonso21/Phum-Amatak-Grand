const $=id=>document.getElementById(id);
const viewNames={overview:'Overview',sites:'Website controls',rules:'Custom filters',settings:'Protection settings'};
const state={model:null,busy:false,dirty:false,statsBusy:false,refreshQueued:false};
const general=[
 ['cosmeticFiltering','Page ad hiding','Use supported EasyList cosmetic filters to hide visible ad elements on ordinary websites; preserve players and sensitive dialogs.'],
 ['readerCleanup','Popup and overlay cleanup','Dismiss clearly optional promotional overlays with native close controls.'],
 ['blockAdRedirects','Ad redirect protection','Block known third-party advertising click destinations. Intended ad links may also be blocked.'],
 ['autoSkip','Streaming auto-skip','Click supported, visible Skip Ad controls without changing the video stream.']
];
const streaming=[
 ['youtubeAutoRecovery','YouTube automatic player-first retry','When a supported hard-block warning is confirmed, allow three first-party ad API XHR paths and reload once without disabling player filtering. Turning it off removes that retry exception.'],
 ['youtubePlayerFirst','YouTube player-first network exception','Allow only three first-party ad API XHR paths; video metadata filtering stays on. May permit some ad API tracking. Turning off also disables automatic retry. Reload YouTube after changes.'],
 ['youtubeFilter','YouTube advanced filtering','Filter recognized player ad metadata. Experimental; may affect video playback.'],
 ['youtubeShortenAds','Shorten detected YouTube ads','Temporarily accelerate and mute confirmed short video ads. These are not counted as network blocks.'],
 ['twitchAdvanced','Twitch video filtering','Optional bundled playlist engine. May buffer or show blank video.'],
 ['netflixFilter','Netflix video filtering','Filter known advert metadata. Experimental.'],
 ['netflixMuteAds','Mute Netflix commercials','Mute positively identified ad breaks and restore audio afterward.'],
 ['primeVideoFilter','Amazon Prime Video ad filtering','Block two known ad-request endpoints on Amazon/Prime Video. Experimental; reload and turn off if playback fails.'],
 ['primeVideoMuteAds','Mute Prime Video commercials','Optional quiet fallback for detected commercial breaks. Does not remove the ads.']
];
$('version').textContent='Version '+chrome.runtime.getManifest().version;
function report(message,isError=false){
  const el=$('notice');el.hidden=!message;el.textContent=message||'';el.classList.toggle('error',isError);
}
function go(name){
  if(!Object.hasOwn(viewNames,name))name='overview';
  $('sectionTitle').textContent=viewNames[name];
  for(const section of document.querySelectorAll('.view'))section.hidden=section.id!==name;
  for(const el of document.querySelectorAll('[data-view]')){
    if(el.dataset.view===name)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');
  }
  report('');
}
for(const el of document.querySelectorAll('[data-view]'))el.onclick=()=>{go(el.dataset.view);location.hash=el.dataset.view;};
window.addEventListener('hashchange',()=>go(location.hash.slice(1)));
go(location.hash.slice(1));
function makeToggles(list,container){
  for(const [id,title,description] of list){
    const row=document.createElement('label');row.className='setting-row';
    const copy=document.createElement('span'),strong=document.createElement('strong'),small=document.createElement('small');
    strong.textContent=title;small.textContent=description;copy.append(strong,small);
    const input=document.createElement('input');input.type='checkbox';input.id=id;input.disabled=true;
    input.onchange=()=>command(id,{enabled:input.checked},'Setting saved. Reload affected tabs if needed.');
    row.append(copy,input);$(container).append(row);
  }
}
makeToggles(general,'generalToggles');makeToggles(streaming,'streamToggles');
const fmt=n=>Number.isFinite(n)?n.toLocaleString():'—';
function renderStats(stats){
  $('lifetimeTotal').textContent=stats?.available?fmt(stats.lifetime):'—';
  $('firstBlock').textContent=stats?.available&&stats.firstBlock?new Date(stats.firstBlock).toLocaleString():'—';
  $('lastBlock').textContent=stats?.available&&stats.lastBlock?new Date(stats.lastBlock).toLocaleString():'—';
  $('sessionTotal').textContent=stats?.available?fmt(stats.total):'—';
  $('statsStatus').textContent=stats?.available?(stats.communityReady?'Live block-rule matches':'Community count incomplete'):'Not available in this installation';
  $('monitoring').textContent=stats?.available?(stats.persistenceWarning?'Live · storage warning':'Live'):'Unavailable';
  $('since').textContent=stats?.available&&stats.started?new Date(stats.started).toLocaleString():'—';
  $('resetStats').disabled=!stats?.available||state.busy;
  if(!stats?.available&&stats?.reason)$('statsStatus').textContent=stats.reason;
}
function renderList(key,id){
  const el=$(id);el.replaceChildren();const list=state.model?.prefs?.[key]||[];
  if(!list.length){const empty=document.createElement('p');empty.className='empty';empty.textContent='No websites added.';el.append(empty);return;}
  for(const host of list){
    const row=document.createElement('div');row.className='domain-row';
    const span=document.createElement('span');span.textContent=host;
    const btn=document.createElement('button');btn.type='button';btn.textContent='Remove';btn.disabled=state.busy;btn.setAttribute('aria-label','Remove '+host);
    btn.onclick=()=>command('manageSite',{list:key,operation:'remove',host},'Website removed. Reload affected tabs.');
    row.append(span,btn);el.append(row);
  }
}
function render(){
  const m=state.model,p=m?.prefs,ready=!!p,enabled=p?.enabled===true;
  $('globalStatus').textContent=!ready?'Disconnected':enabled?'Protection active':'Protection paused';
  $('statusDot').classList.toggle('active',ready&&enabled);$('heroTitle').textContent=!ready?'Connecting to Chrome…':enabled?'Protection is active':'Protection is paused';
  $('globalToggle').textContent=enabled?'Pause protection':'Enable protection';$('globalToggle').disabled=!ready||state.busy;
  $('sourceRules').textContent=fmt(m?.filterInfo?.sourceFilters);$('cosmeticRules').textContent=fmt(m?.filterInfo?.cosmeticTotal);
  $('totalRules').textContent=fmt(m?.filterInfo?.total);$('allowedTotal').textContent=ready?fmt(p.allowSites.length):'—';
  $('customTotal').textContent=fmt(m?.customRules?.total);
  $('lastUpdate').textContent=m?.filterInfo?.updated?new Date(m.filterInfo.updated).toLocaleString():'—';
  $('listSource').textContent=m?.filterInfo?.error||m?.filterInfo?.source||'Waiting for installed filters.';
  $('refresh').disabled=!ready||state.busy;$('refresh').textContent=state.busy?'Please wait…':'Check for filter updates';
  $('allowForm').querySelector('button').disabled=!ready||state.busy;$('compatForm').querySelector('button').disabled=!ready||state.busy;
  renderList('allowSites','allowList');renderList('compatSites','compatList');
  for(const [id] of [...general,...streaming]){
    $(id).checked=ready?!!p[id]:false;$(id).disabled=!ready||state.busy;
  }
  if(!state.dirty&&m?.customRules)$('ruleEditor').value=m.customRules.text||'';
  $('ruleEditor').disabled=!ready||state.busy;$('saveRules').disabled=!ready||state.busy||!state.dirty;$('revertRules').disabled=!ready||state.busy||!state.dirty;
  $('ruleCount').textContent=ready?fmt(m.customRules?.total||0)+' installed':'—';
  $('editState').textContent=!ready?'Waiting for extension':state.dirty?'Unsaved changes':'All changes saved';
  renderStats(m?.stats);
}
async function request(type,extra={}){
  const response=await chrome.runtime.sendMessage({type,...extra});
  if(!response?.ok)throw new Error(response?.error||'Extension did not respond.');
  return response;
}
async function load(){
  if(state.busy){state.refreshQueued=true;return;}
  try{state.model=await request('status');render();}
  catch(e){report(e.message,true);render();}
}
async function command(type,extra={},success='Changes saved.'){
  if(state.busy)return false;
  state.busy=true;render();report('');
  if(type==='customRules'){$('ruleError').hidden=true;$('ruleError').textContent='';}
  try{
    state.model=await request(type,extra);
    if(type==='customRules')state.dirty=false;
    if(type==='refresh'&&state.model.filterInfo?.error)report(state.model.filterInfo.error,true);
    else report(success);
    return true;
  }catch(e){
    report(e.message,true);
    if(type==='customRules'){$('ruleError').hidden=false;$('ruleError').textContent=e.message;}
    return false;
  }finally{
    state.busy=false;render();
    if(state.refreshQueued){state.refreshQueued=false;void load();}
  }
}
$('globalToggle').onclick=()=>command('global',{enabled:!state.model?.prefs?.enabled},'Global protection updated. Reload affected tabs.');
$('refresh').onclick=()=>command('refresh',{},'Filters updated.');
$('resetStats').onclick=()=>command('resetStats',{},'All counters reset.');
for(const [formId,inputId,list] of [['allowForm','allowInput','allowSites'],['compatForm','compatInput','compatSites']]){
  $(formId).onsubmit=async event=>{
    event.preventDefault();const host=$(inputId).value.trim();
    if(await command('manageSite',{operation:'add',list,host},'Website added. Reload affected tabs.'))$(inputId).value='';
  };
}
$('ruleEditor').oninput=()=>{
  state.dirty=$('ruleEditor').value!==(state.model?.customRules?.text||'');$('ruleError').hidden=true;render();
};
$('revertRules').onclick=()=>{state.dirty=false;$('ruleError').hidden=true;render();};
$('saveRules').onclick=()=>command('customRules',{text:$('ruleEditor').value},'Custom filters saved and applied.');
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local'&&['prefs','customRules','filterInfo'].some(key=>Object.hasOwn(changes,key)))void load();
});
setInterval(async()=>{
  if(document.hidden||state.statsBusy||state.busy||!state.model)return;
  state.statsBusy=true;
  try{const r=await request('stats');state.model.stats=r.stats;renderStats(r.stats);}catch{}
  finally{state.statsBusy=false;}
},1500);
void load();
