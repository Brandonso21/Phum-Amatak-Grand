// Register the player filter before Netflix page scripts, only when enabled.
export const NETFLIX_ENGINE_ID='shieldblock-netflix-early-v1';
const PREFIX='shieldblock-netflix-early-';
const matchHost=(host,domain)=>host===domain||host.endsWith('.'+domain);
export function desiredNetflixRegistration(prefs){
  const allowed=[...(prefs.allowSites||[]),...(prefs.compatSites||[])];
  if(prefs.enabled===false||prefs.netflixFilter!==true||allowed.some(d=>matchHost('netflix.com',d)))return null;
  return {
    id:NETFLIX_ENGINE_ID,matches:['https://*.netflix.com/*'],
    excludeMatches:allowed.filter(d=>d.endsWith('.netflix.com')).map(d=>'https://*.'+d+'/*').sort(),
    js:['netflix-filter.js'],allFrames:false,runAt:'document_start',world:'MAIN',persistAcrossSessions:true
  };
}
export async function syncNetflixRegistration(prefs,scripting=chrome.scripting){
  if(!scripting?.getRegisteredContentScripts)throw new Error('Browser scripting permission or API is unavailable.');
  const registered=await scripting.getRegisteredContentScripts();
  const current=registered.filter(s=>s.id.startsWith(PREFIX));
  const desired=desiredNetflixRegistration(prefs);
  const stale=current.filter(s=>!desired||s.id!==desired.id).map(s=>s.id);
  if(stale.length)await scripting.unregisterContentScripts({ids:stale});
  if(!desired)return {registered:false,error:null};
  const same=current.find(s=>s.id===desired.id);
  if(!same)await scripting.registerContentScripts([desired]);
  else if(JSON.stringify((same.excludeMatches||[]).slice().sort())!==JSON.stringify(desired.excludeMatches))
    await scripting.updateContentScripts([{id:desired.id,excludeMatches:desired.excludeMatches}]);
  return {registered:true,error:null};
}
