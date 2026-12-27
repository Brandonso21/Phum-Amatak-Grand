# ShieldBlock changelog

## 3.2.0 — YouTube player ad protection

- Enabled upgraded early player metadata filter and finite-ad shortening;
  a one-time migration clears exact YouTube root exceptions from 3.1 while
  preserving other sites, counters and custom rules.
- Expanded recognized fetch/XHR, native Response, initial data, serialized
  envelopes, resolve_url/watch/playlist coverage. Media data and playback
  status are preserved.
- Removed the #player-ads container hide.
- Replaced automatic broad compatibility with a selective three-path
  first-party XHR retry that does not disable the player engine. May still
  permit ads/tracking or leave enforcement active; not live-site verified.
- Added toolbar connection and action counters; restored protection button
  now enables the actual player filtering and reloads.
- Added regression tests of the new response handling, migration, rule scope
  and shortener safeguards. Chrome launch denied before extension loaded.

## 3.1.0 — YouTube playback recovery

- Confirm a visible hard playback warning (English UI) before automatically enabling
  YouTube-only compatibility and reloading the same active video tab once.
- No automatic full pause or warning removal. The persistent compatibility exception
  can allow ads; manual full pause and restore actions are available in the popup.
- Restoring full protection disables automatic recovery until deliberately re-enabled.
- New recovery toggle in the dashboard and popup; trusted sender and route validation.
- Existing rules, counters, custom filters, and other sites remain unchanged.
- Added detector, service-worker and UI regression tests. Actual Chrome launch
  failed before extension load (environment socket restriction); no live-site pass claimed.

## 3.0.0 — Everyday ad blocking and verified counters

- Bundled an immediately enabled static network snapshot: 111,967 distinct
  supported EasyList/EasyPrivacy network filters (includes exceptions),
  grouped into 13,905 actual DNR rules by equivalent conditions.
- Daily validated dynamic refresh replaces the static snapshot only on
  success; failures keep the previous working rules and cosmetic data.
- Added 23,945 compiled cosmetic entries, site exceptions and reversible
  visible-element filtering for ordinary pages. Efficient ID/class matching,
  throttled scans and bounded complex-selector batches. Dedicated streaming
  sites keep their existing site-specific styling and playback tools.
- Verified network match events now populate session, tab and persistent
  all-time totals, plus first/last timestamps. Cosmetic element counts are
  separate. No synthetic values or browsing history are stored.
- Preserved prior custom rules, allowlist and experimental playback settings.
  New page hiding is enabled by default; user can turn it off. Existing
  optional video tools remain opt-in, and no new Chrome permission is added.
- Added reproducible filter source files and local cosmetic validation page.
- Chrome for Testing was downloaded but launch was denied by the execution
  environment. Actual browser installation, live ad blocking and performance
  measurements remain unverified. No guarantee of blocking every advertisement.

## 2.1.0 — Prime Video opt-in support

- Added optional, separately switchable filtering for two known Prime Video
  ad-request endpoints on amazon.com and primevideo.com (default OFF).
  Limited to XHR; no media/manifest/DRM rewriting. Global pause, per-site
  allowlist and playback compatibility still override this ruleset.
- Added optional, visible ad-countdown-based Prime Video commercial muting,
  with original mute state preservation and cleanup. This is not ad removal.
- Added both settings to the toolbar and dashboard, with status and repair
  reload support; counted real matching block events in existing statistics.
- Preserved existing settings, rules, and feature behavior; no new permissions.
- Added network-matching, mute lifecycle and UI/worker regression tests.
- Prime Video live playback and real Chrome extension installation remain
  unverified; some ads cannot be safely blocked and the optional rules can
  cause playback issues. Disable and reload if affected.

## 2.0.0 — Dashboard and filtering upgrade

Upgraded the existing ShieldBlock 1.9.0 source; preserved the icon, filter
snapshot, community licensing, existing popup/reader cleanup, per-site
compatibility, native ad skipping, Twitch vendor engine and optional YouTube
and Netflix features.

### Added
- A redesigned compact toolbar popup and full dashboard (Overview, Website
  controls, Custom filters, Protection settings).
- Live session and current-tab **network block-rule match** counters for
  unpacked installations. Counts come from Chrome's debug match events,
  ignore allow rules, require feedback access and are not estimated ads.
- Allowlist and playback-compatibility domain management, including exact
  add/remove and input validation.
- Up to 500 distinct custom network filters, supported exceptions, line-level
  validation, atomic DNR change, clear/discard control and update preservation.
- An optional, enabled-by-default static ruleset for narrowly scoped known
  third-party ad-click redirect destinations; native browser popup protection
  remains useful for arbitrary new windows.
- Additional narrow built-in tracker endpoints.
- Loopback-only manual network and popup smoke-test fixtures.

### Changed
- Community compilation balances host and path filters, correctly treats
  supported document exceptions, rejects inherited modifier properties and
  duplicate domain modifiers, and keeps distinct action ID ranges.
- Daily list refresh uses the same safer compiler, preserves previous active
  rules on failure, and does not hold the settings queue while downloading.
- Existing compatible community rules migrate to stable ID ranges.
- YouTube's experimental filter recognizes bounded player-response envelopes
  and skips unrelated JSON shapes. Normal playback/DRM URLs are not modified.
- Native skip monitoring avoids perpetual polling on ordinary pages without
  video, removes duplicated YouTube selector scans, and checks the control's
  visible hit target. Offscreen and covered buttons are not clicked.
- Worker settings changes no longer retrieve the entire dynamic list; session
  initialization avoids repeating full rule installation on worker suspension.
- Session statistics are batched; no matched request URLs or identifiers are
  persisted. Counts do not represent unique ads or time/data saved.
- Popup cleanup does not act in hidden documents.

### Fixed
- Settings and custom-rule updates use disjoint ID namespaces; list refreshes
  and global pause do not delete custom rules.
- Privileged UI messages are restricted to the extension's own popup/dashboard
  and input types are validated. No content-script preference writes.
- Storage notification ordering in page scripts prevents an older initial read
  from overriding a newer setting.
- Allowlist entries covering a parent domain are not silently removed by a
  subdomain's toolbar toggle; the dashboard exposes exact removal instead.
- Invalid custom edits leave prior rules installed; failed storage writes attempt
  to roll back the DNR custom rules.
- All app UI text is assigned through textContent/value, not untrusted HTML.

### Limitations
- Chrome feedback event permission is new in 2.0 and live counters are
  available only for unpacked development installations. A packed build shows
  unavailable rather than fabricating a zero. Counts begin when monitoring is
  active and can be incomplete if rule migration or session storage fails.
- The Chrome executable was unavailable in the build environment. Real
  browser, live site, CPU/memory and video-ad effectiveness tests remain
  unverified; see TEST-RESULTS.txt and the manual test guide. The third-party
  minified Twitch engine remains unchanged; no independent security audit is
  claimed. Community-list parsing is a supported subset, not a full ABP engine.
- Actual subscription gates, non-dismissible or ambiguous dialogs, embedded or
  server-stitched ads, and unknown navigation redirects may remain.

## 1.9.0 — Popup cleanup
Native dismissal of clearly optional newsletter, offer and full-screen ad
dialogs; protects paywalls and active media; added popup tests.

## 1.8.0 — Playback-first update
Conservative media safeguards, per-site compatibility, native skip monitoring,
community update fallback and opt-in experimental streaming engines.
