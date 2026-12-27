// Used by the extension popup and filter compiler. The document-start
// content script has an independent copy of the host list (see verify.mjs).
export const STREAMING_DOMAINS=[
  'youtube.com','youtu.be','twitch.tv','kick.com','netflix.com','hulu.com',
  'primevideo.com','amazon.com','disneyplus.com','peacocktv.com',
  'paramountplus.com','max.com','hbomax.com','tubitv.com','tubi.tv',
  'pluto.tv','crunchyroll.com','dailymotion.com','rumble.com','vimeo.com',
  'therokuchannel.roku.com','plex.tv','fubo.tv','sling.com',
  'tv.apple.com','espn.com','cbssports.com','nbcsports.com','distro.tv',
  'stirr.com','watch.nba.com','nfl.com','bigolive.tv','trovo.live',
  'facebook.com','instagram.com','tiktok.com','x.com'
];
export const STREAM_CDNS=['ttvnw.net','jtvnw.net','live-video.net','nflxvideo.net','googlevideo.com','bamgrid.com'];
export const VIDEO_AD_DOMAINS=['doubleclick.net','googlesyndication.com','googleadservices.com','imasdk.googleapis.com','fwmrm.net','spotxchange.com','spotx.tv','springserve.com','lkqd.net','innovid.com','ad.mox.tv','amazon-adsystem.com','smartadserver.com','pubmatic.com','rubiconproject.com','openx.net'];
export const domainMatches=(host,domain)=>host===domain||host.endsWith('.'+domain);
export const isStreamingHost=host=>STREAMING_DOMAINS.some(domain=>domainMatches(host,domain));
export function isStreamingRule(rule){
  const condition=rule.condition;
  const filterHost=condition.urlFilter?.match(/^\|\|([a-z0-9.-]+)(?:\^|\/|\?|\||$)/i)?.[1]?.toLowerCase();
  return Boolean(filterHost&&[...STREAMING_DOMAINS,...STREAM_CDNS,...VIDEO_AD_DOMAINS].some(d=>domainMatches(filterHost,d)))
    ||(condition.initiatorDomains||[]).some(isStreamingHost);
}
