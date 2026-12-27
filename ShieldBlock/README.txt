SHIELDBLOCK 3.2.0 — Ad blocking & protection dashboard
Chrome desktop / Chromium-based browsers • Manifest V3 • Chrome 121+

INSTALL / UPGRADE
1. Extract ShieldBlock-3.2.0-Source.zip.
2. In Google Chrome open chrome://extensions, enable Developer mode, and click
   Load unpacked. Select the extracted ShieldBlock folder containing manifest.json.
3. To preserve settings on an existing unpacked installation, first back up
   the old folder, replace its files with the new version, remove any old
   generated _metadata directory, then click Reload on its extension card.
   Alternatively, remove the old extension and load the new folder; that
   creates a fresh installation and may reset settings.
4. Do not run two copies simultaneously. Pin ShieldBlock; reload existing tabs.
5. Click the toolbar icon, then Open dashboard for advanced controls.

FEATURES
- Fast native network protection: a default-enabled static ruleset is ready
  without waiting for the worker to download or install rules. The bundled
  December 20 snapshot represents 111,967 distinct supported network filters
  (including exceptions), grouped into 13,905 Chrome rules. Daily refreshes
  recompile supported rules and atomically switch to the dynamic list.
- Reversible cosmetic ad hiding on everyday websites, using 23,945 compiled
  EasyList/EasyPrivacy cosmetic entries and domain exceptions plus explicit
  ad markers. Site-specific selectors and generic exceptions are supported;
  unsupported procedural filters are not executed. Player containers, sensitive
  dialogs, forms, normal iframes and core page landmarks are preserved. Dedicated
  streaming sites retain the original streaming-specific protections.
- Daily automatic list refresh and manual refresh. Failed downloads/validation
  retain the previous list. Unsupported list syntax is skipped. The compiled
  DNR-rule count, represented source-filter count, cosmetic-filter count and
  last successful update are displayed. Rule counts are not ad counts.
- Ad redirect protection blocks a limited set of explicit third-party ad-click
  navigation destinations. It can also block an intentional advertisement link;
  switch it off if needed. Chrome's own popup protection is still useful for
  unrecognized windows and redirects. No arbitrary tabs are closed.
- Optional promotional overlays are dismissed with their native close control.
  Genuine paywalls, sensitive dialogs and active video players are protected.
- Native Skip Ad controls on supported pages; updated YouTube metadata filtering
  and confirmed-ad shortening are ON in 3.2. Twitch and Netflix experimental
  choices and all non-YouTube preferences are preserved.
- Amazon Prime Video: optional ad-request filtering and optional commercial
  muting on amazon.com and primevideo.com. Both default to OFF. See below.
- Playback compatibility relaxes potential playback-critical requests and
  page modifications for one domain and its subdomains while leaving image
  and beacon filtering. Full pause is a stronger per-site/global exception.
- Full dashboard website allowlist, playback exceptions and custom filters.

YOUTUBE PLAYER AD PROTECTION (3.2.0)
- The earlier recovery mode switched YouTube into broad compatibility and
  could disable the actual player filter. In 3.2, the updated document-start
  player filter is enabled by default, including existing 3.1 installations.
- The upgrade intentionally removes the exact youtube.com root from both
  site exception lists (including www.youtube.com, which is canonicalized)
  once, to restore blocking. Other domain exceptions, subdomain exceptions,
  counters, global pause, custom filters and other settings are preserved.
  The user can pause or turn off individual player tools again anytime.
- Recognized player, get_watch, resolve_url, watch and playlist responses
  are handled through fetch, native Response methods, clones, XHR, initial
  page data and serialized player response envelopes. Only known advert
  metadata fields are removed from player-shaped data. No stream URLs,
  media segments, DRM, cookies, account credentials, or enforcement
  playability status are altered. The old #player-ads cosmetic hide is
  removed to avoid hiding that player container.
- When a visible English hard-block warning is confirmed, automatic
  player-first retry enables three narrowly scoped YouTube first-party XHR
  allow rules for older ad/API requests (pagead, api/stats/ads, get_midroll_info)
  and reloads the active video tab once. This is an experimental response
  to network-request failures, not a verified anti-adblock bypass. The
  player-response filter, ad shortening, native skip, and other network
  blocks stay enabled. Some ad API requests/tracking may pass, and ads or
  the warning can remain. No automatic site-wide compatibility or pause.
- Enable/disable automatic retry and the narrow player-first exception
  in Protection settings. Turning automatic retry OFF removes the
  exception; turning the exception OFF also disables automatic retry.
  Use the toolbar's Activate YouTube blocking & reload to remove matching
  YouTube site exceptions, enable the player and shortener, reset the
  selective exception, and retry the updated filter.
- Native skip clicks and positively detected finite short advertisements
  may be accelerated/muted as an independent fallback. Ordinary video,
  infinite/live content, absent ad controls, disabled settings, and
  source changes are guarded. The fallback is not an ad-block count.
- The YouTube toolbar displays engine connection, ad metadata fields
  removed, actual native skip clicks and shortening attempts; these are
  separate from genuine network request rule matches (not unique ads).
- No guarantee of removing server-inserted or same-stream ads, avoiding
  enforcement, or maintaining live playback in all circumstances. Actual
  Google Chrome launch again failed before extension load in this
  environment. Read TEST-RESULTS.txt and CHROME-TEST-GUIDE.md.
- Evidence for the expanded known player paths and #player-ads exception:
  https://github.com/uBlockOrigin/uAssets/blob/master/filters/quick-fixes.txt
  (Independent implementation; no third-party executable code copied.)
  YouTube help: https://support.google.com/youtube/answer/14129599

AMAZON PRIME VIDEO (EXPERIMENTAL)
Open Protection settings in the dashboard (or Experimental video tools in
the toolbar). Enable Amazon Prime Video ad filtering and reload the player.
The opt-in rules block only /cdp/getVideoAds XHR requests on the two supported
domains with Amazon/Prime initiators. They do not modify manifests, DRM,
streams, authentication, or subscription access. If playback buffers or fails,
turn the setting OFF and reload. Site pause and playback compatibility also
override these rules. Some video ads use the same playback pipeline as the
feature; this filter cannot guarantee removal. No logged-in live Prime test
was performed.
Optional Mute Prime Video commercials uses a visible, dedicated player ad
countdown and restores audio when the cue disappears, the player changes,
or protection stops. It does not block, skip or shorten an unskippable ad.
The ordinary auto-skip feature still clicks supported native Skip Ad controls.
Do not add the same endpoint as a custom rule if you want the dedicated switch
to control it.

DASHBOARD / REAL STATISTICS
Open the extension's toolbar popup, select Open dashboard.
Live counters show actual network BLOCK-rule match events for the current
Chrome browser session, current tab and all time since this version was
installed or counters were reset (not unique ads, tracking identities, bytes
saved or seconds saved). First and last observed block timestamps are shown.
The toolbar separately counts currently hidden visible DOM elements that the
new cosmetic engine actually hid. Older streaming CSS and dismissal attempts
are not counted as confirmed network events or added to the hidden-element count. Chrome makes its debug event available only
to unpacked development extensions with declarativeNetRequestFeedback.
The existing feedback permission enables those events. Events may deliver
URL information to the local worker, but ShieldBlock stores only numeric
counters and first/last timestamps, not URLs, request IDs or history. Tab and
session counts use storage.session; the all-time count uses storage.local.
Batched saves may lose recently observed events on abrupt browser termination.
Reset all counters clears both the session and persistent totals. No previous
version lifetime value is invented. The dashboard states when monitoring is
unavailable/incomplete. They do not estimate prevented banner impressions.
Page skip/popup numbers are explicitly labeled attempts. Cosmetic hiding is
not a network block, and network block events are not unique ads. Counts are
shown as unavailable if Chrome feedback is unavailable.
Additional debug event traffic and storage batching may incur some overhead;
no measured CPU/memory benchmark is claimed.

CUSTOM FILTERS
Open Custom filters in the dashboard. One network filter per line.
Examples:
  ! Comment
  ||ads.example.com^$third-party
  @@||example.com/required.js$script
  @@||example.com^$document
Supported: domain-anchored and simple URL filters, domain= scope,
third-party/first-party, match-case, common resource types and supported
exceptions (including document exceptions). 500 unique rules, 100,000
characters. No cosmetic selector, scriptlet, arbitrary regular expression,
remote code, redirect modifier or arbitrary main-frame block support.
Invalid lines fail the edit rather than silently installing partial rules.
Generic filters do not override media safeguards, custom exceptions take
priority over ordinary ad rules, and the global/site pause and playback
compatibility rules remain stronger than custom rules.

WHEN VIDEO OR A SITE BREAKS
1. Open the toolbar popup and enable Playback compatibility for that site.
2. If necessary, pause protection on that site and reload.
3. Turn off experimental video filters and reload. Do not combine competing
   video blockers. Some ads are mixed with real media and cannot safely be
   removed by a general-purpose extension.
4. On the dashboard, review custom filters and site exceptions. Remove any
   unwanted entries and reload. No paywall bypass, DRM modifications,
   authentication changes, account access, or video-stream guarantee is made.
5. Click Repair page protection or reload the page if the content script
   was not injected. Existing tabs need reload after extension updates.

PRIVACY AND PERMISSIONS
HTTP(S) host access allows filtering and page code injection. Storage and
alarms support local settings and daily list refresh. Scripting is used to
restore bundled content scripts and register explicitly enabled optional
player features. activeTab grants access to the current tab when invoked.
declarativeNetRequestFeedback is used for local unpacked-development
statistics. No server analytics or URL log is added. Filter downloads
are plain text from easylist.to, with credentials omitted and HTTPS redirects
rejected; downloaded text is parsed, never executed. The bundled upstream
Twitch engine makes additional Twitch playback requests when enabled.
Its files and legal notices are unmodified; this is not an independent
third-party security audit.

VALIDATION / TESTING
- Run npm test from the ShieldBlock folder (Node 22+; no installation of
  dependencies is required). TEST-RESULTS.txt records the actual build run.
- Automated tests simulate Chrome APIs, DNR matching and DOM behavior,
  plus exercise source compilation, rule quotas, UI wiring, stats, settings,
  playback safeguards and filter updates. They are not real-browser tests.
- Google Chrome for Testing 159.0.8154.112 was downloaded and launch attempted;
  the environment denied its required socket operation (Operation not
  permitted), so actual Chrome extension installation and live site tests
  have NOT been performed. Independent CSS parsing and DOM selector testing
  are included in the report; they are not browser layout/playback tests.
- See CHROME-TEST-GUIDE.md for a repeatable Chrome validation procedure.
  tests/manual/serve-smoke.py provides local test pages for two hostnames
  with harmless script probes, optional/preserved-modal and cosmetic fixtures.
- CHANGELOG.md lists changes and limitations.

FILTER SOURCE ATTRIBUTION
Bundled EasyList and EasyPrivacy 202612201409
(December 20, 2026, 14:09 UTC). Reproducible source lists and build script
are included in filter-sources/ and scripts/. EasyList authors: https://easylist.to/
https://easylist.to/easylist/easylist.txt
https://easylist.to/easylist/easyprivacy.txt
Licensing: https://easylist.to/pages/licence.html
Transformed snapshot under Creative Commons Attribution-ShareAlike 3.0:
https://creativecommons.org/licenses/by-sa/3.0/
Chrome DNR reference:
https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest/
Purple Ads Blocker licenses, notices and source references: vendor/purple/.
