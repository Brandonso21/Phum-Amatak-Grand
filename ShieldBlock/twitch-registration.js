// Keep the upstream MAIN-world engine restricted to Twitch and register it
// only while Twitch protection is enabled. Registration survives browser restarts.
export const TWITCH_ENGINE_ID='shieldblock-twitch-purple-210';
export const TWITCH_VERSION='2.10.0';
const PREFIX='shieldblock-twitch-purple-';
const matchHost=(host,domain)=>host===domain||host.endsWith('.'+domain);
export function desiredRegistration(prefs){
  const allowed=[...(prefs.allowSites||[]),...(prefs.compatSites||[])];
  if(prefs.enabled===false||prefs.twitchAdvanced!==true||allowed.some(d=>matchHost('twitch.tv',d)))return null;
  const excludeMatches=allowed.filter(d=>d.endsWith('.twitch.tv')).map(d=>'https://*.'+d+'/*').sort();
  return {
    id:TWITCH_ENGINE_ID,
    matches:['https://*.twitch.tv/*'],
    excludeMatches,
    js:['vendor/purple/bundle.js','twitch-engine-marker.js'],
    allFrames:false,
    runAt:'document_start',
    world:'MAIN',
    persistAcrossSessions:true
  };
}
export async function syncTwitchRegistration(prefs,scripting=chrome.scripting){
  if(!scripting?.getRegisteredContentScripts)throw new Error('Browser scripting permission or API is unavailable.');
  const all=await scripting.getRegisteredContentScripts();
  const existing=all.filter(s=>s.id.startsWith(PREFIX));
  const desired=desiredRegistration(prefs);
  const stale=existing.filter(s=>!desired||s.id!==desired.id).map(s=>s.id);
  if(stale.length)await scripting.unregisterContentScripts({ids:stale});
  if(!desired)return {registered:false,version:TWITCH_VERSION,error:null};
  const current=existing.find(s=>s.id===desired.id);
  if(!current)await scripting.registerContentScripts([desired]);
  else if(JSON.stringify((current.excludeMatches||[]).slice().sort())!==JSON.stringify(desired.excludeMatches))
    await scripting.updateContentScripts([{id:desired.id,excludeMatches:desired.excludeMatches}]);
  return {registered:true,version:TWITCH_VERSION,error:null};
}
