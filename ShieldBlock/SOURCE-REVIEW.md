# 3.2.0 supplemental source review
- Reviewed 3.1 player, content, registration, recovery, preference, compiler,
  statistics, toolbar and dashboard modules before changing them.
- Key failure: automatic 3.1 playback compatibility suppressed the
  dynamically registered player filter and native skip/shortening.
- Expanded independently implemented player response handling based on the
  recognized paths documented in the uAssets quick-fixes list, consulted
  December 27, 2026:
  https://github.com/uBlockOrigin/uAssets/blob/master/filters/quick-fixes.txt
  Particularly resolve_url prefetch playerResponse, player/get_watch,
  watch/playlist and the exception for the #player-ads container.
  No upstream code, client identity spoofing, or anti-enforcement callbacks
  copied; do not claim the same coverage as uBlock.
- The three legacy first-party API XHR allowances are a scoped experimental
  retry, drawn from ShieldBlock's existing base block rules 31-33, not
  demonstrated live-site fixes. Explicit custom high-priority blocks
  remain stronger, full pause/compatibility remain available manually.
- The v5 preferences migration intentionally clears only the exact YouTube
  root from the old exception lists and activates player filtering and
  shortener; later choices are preserved. Other sites are unaffected.
- No added extension permissions, remote execution, account data collection
  or changes to media manifests or player access status. Network match
  counters do not count the new allow rules; player metrics stay separate.
- Live browser launch failed on a fresh official Chrome for Testing binary;
  Node tests use native Fetch Response objects, Chrome API mocks, DOM mocks
  and an approximate DNR evaluator. They cannot establish site-wide
  blocking performance or a successful anti-adblock bypass.

# 3.1.0 supplemental source review
- Reviewed 3.0 source, including player registrations, preference priority,
  content status, statistics, popup/dashboard and their tests before modifying.
- New isolated YouTube detector requires matched warning text, visible native
  allow-ad control, two observations, supported video route, and no visible
  playing video. It never changes the site warning, player, media or controls.
- Worker accepts recovery only from a same-extension top-level active YouTube
  document whose active tab still matches the route. Uses the existing
  serialized preference pipeline, and the compatibility exception prevents
  repeated auto-reloads. Full allowlist changes require privileged UI action.
- No new extension permissions, external scripts or filter snapshot changes.
  Recovery events do not increment the blocked-request counters. Prior
  statistics and custom rules are preserved on same-folder upgrade.
- Limitations: English hard warning detection is DOM-dependent. Compatibility
  is persistent and may permit advertising; manual full pause permits ads.
  No live browser performance or playback result verified.
 
# 3.0.0 supplemental source review
- Reviewed the existing 2.1 worker, preference policy, DNR compiler, settings,
  network event counters, cosmetic CSS, player and popup protections.
- Downloaded the two official source lists on December 20, 2026 and compiled
  all 111,967 supported distinct network filters; grouping used only
  equivalent case-insensitive pure-domain rules within identical conditions.
  Chrome reference: https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest/
- Added static fallback and transactional dynamic replacement; custom and
  preference ID namespaces are unchanged. Static and dynamic event counters
  classify block IDs separately from allow IDs.
- Cosmetic list entries are interpreted as DOM selectors only, never as
  JavaScript, injected CSS or HTML. The engine protects sensitive containers
  and players, restores hidden elements when settings or selectors change,
  and counts only actual verified marker/display transitions.
- Website compatibility and global/domain pause remain stronger than ordinary
  filtering. No additional Chrome permissions or external runtime code.
- Actual Chrome launch was blocked by an environment socket restriction.
  Simulations, independent CSS parsing and DOM fixtures are not evidence of
  live website ad-blocking rates or performance. Some same-stream, embedded,
  unsupported-procedural and anti-block ads may remain.
- Raw EasyList/EasyPrivacy sources and attribution are included for reproducible
  builds. See filter-sources/ATTRIBUTION.md.

# 2.1.0 supplemental source review
- Reviewed 2.0.0 network rules and compiler, background preference transaction,
  statistics classification, popup/dashboard wiring, generic native skip,
  and existing video-specific features before extending them.
- Added independent opt-in Prime rules and isolated mute monitor. No new
  permissions, external runtime dependencies, remote code or stream changes.
- Evidence for the two network endpoints: AdGuardFilters issue #215651
  (positive user report, November 2025) and #230890 (includes both endpoints
  and notes inconsistent playback):
  https://github.com/AdguardTeam/AdguardFilters/issues/215651
  https://github.com/AdguardTeam/AdguardFilters/issues/230890
- Prime's official help states regular advertisements cannot be skipped:
  https://www.primevideo.com/help?nodeId=TXtSPi1i6uXutSdyGr
- Publicly documented dedicated player timer selector: 
  https://greasyfork.org/en/scripts/478102-auto-hide-next-up-card-for-amazon-prime-video/code
  Only the observed DOM class names were used; the mute logic was written anew.
- Browser/API simulation is not live-site evidence. The optional filter may
  fail to block ads or cause a player error; muting requires a supported
  visible timer and may miss changed UI variants. No claim of comprehensive
  Prime Video ad coverage or a live-site test.

# Source review and implementation notes

Reviewed existing ShieldBlock 1.9.0 project and upgraded it in place rather
than creating a new extension. The original archive is unchanged. The following
application components were inspected before changes:

| Component | Review / outcome |
|---|---|
| manifest.json | Manifest V3 entry points, permissions, host scopes and DNR resources; added dashboard, navigation ruleset and feedback permission. |
| background.js | Settings, dynamic rules, refresh, player registration and message handling; isolated rule ID namespaces, atomic rule updates, concurrent download, session initialization and UI sender checks. |
| filter-compiler.js, playback-protection.js, streaming-sites.js | Supported filter subset, priorities, host scope and media safeguards; balanced filter selection, document exceptions and input validation. |
| base-rules.json, streaming-rules.json, initial-rules.json | Inspected rule counts, actions, ID ranges, resource types and representative patterns. Original bundled snapshot/license retained and migrated at runtime. |
| content.js / content.css | Native skipping and cosmetic filtering, player protection and CPU wakeups; no recurring skip timer on a page without videos, hit-target check and fewer duplicate scans. |
| reader-cleanup.js | Existing safe native controls, paywall/sensitive-dialog and playback protections retained; skips background-hidden documents. |
| youtube-filter.js / youtube-ad-fast.js / youtube-registration.js | Preserved optional opt-in/off defaults; narrower recognized player shapes and bounded envelope parsing, storage race fix. |
| netflix-filter.js / netflix-ad-mute.js / netflix-registration.js | Preserved existing experimental filters and player controls; storage race fix. |
| twitch-bridge.js / twitch-registration.js / twitch-engine-marker.js / vendor/purple | Reviewed integration, scoped registration, vendor provenance, URLs and selected dynamic API indicators; vendor bundle and notices kept unchanged. The minified third-party engine was not independently security-audited. |
| popup.html / popup.css / popup.js | Redesigned UI with connected existing controls, new actual network counters and dashboard navigation. |
| tests / README / assets | Preserved tests and icon assets, added regression and UI-wiring tests, manual loopback tests and documentation. |

## Design decisions

- Live count is a Chrome block-rule match count, not a unique advertisement
  count. No made-up statistics, background browsing history, bandwidth-saving
  claims or estimated performance numbers. On packed installations Chrome's
  debug events are unavailable; interface displays unavailable.
- Preserve the user-controlled compatibility and pause paths. Explicit
  third-party ad-click paths are blocked by the new optional navigation rules
  rather than closing arbitrary windows or blocking general navigation.
- Keep experimental Twitch, YouTube and Netflix features optional since
  a real live-stream test is unavailable. Existing preferences are preserved.
- Preserve legitimate subscription, authentication and DRM gates.
- Use only plain text filter downloads, no injected downloaded executable code.
- Rule/compiler/session quotas and action IDs are tested with simulations;
  real Chrome schema acceptance is an unverified part of the manual test plan.

## Security scope

The changes improve input validation, privilege separation, URL/permission
scope, atomic updates and data minimization. This is a source review, not a
penetration test, full dependency security audit, Chrome Web Store review or
guarantee that the extension has no vulnerabilities.
