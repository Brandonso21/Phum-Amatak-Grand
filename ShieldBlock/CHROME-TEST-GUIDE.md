# Manual Google Chrome validation

**Status:** real Chrome launch was attempted but blocked by the execution environment. These steps have not been executed in Chrome. Automated tests are
recorded separately. Results depend on Chrome version, site, region and
whether ads actually appear.

## Installation and dashboard
1. Load the unpacked ShieldBlock folder using `chrome://extensions`.
2. Confirm there are no extension load/service-worker errors. Check the
   toolbar popup and the full dashboard. Confirm a community-rule count
   appears, default state is active, and the custom editor and allowlist
   can be opened.
3. Open the developer console if Chrome reports errors. Record the actual
   browser version and extension version, not an estimated pass result.

## YouTube player-ad protection (3.2.0)
1. Disable any other ad-blocking extensions for this comparison. Confirm
   ShieldBlock version 3.2.0 in chrome://extensions and reload it.
2. Open an ordinary video or livestream, then click the toolbar's
   Activate YouTube blocking & reload. After the page loads, open the
   toolbar; check Engine: loaded and whether the ad field count rises.
   Zero can mean the page did not expose a recognized ad payload, not that
   every ad was blocked. Keep network counts separate from player counts.
3. If the supported hard warning occurs, verify ShieldBlock enables only
   the three first-party XHR exceptions and reloads the active tab once.
   YouTube is NOT added to compatibility or pause. Verify registration
   and player filtering stay on. Record actual playback, ads and warnings.
4. Test a regular video and a livestream separately, including a native
   Skip Ad button and an ad followed by content; check speed/audio
   returns to normal and the warning is not hidden.
5. Test a different site after the warning to verify protection remains on.
6. In Protection settings, turn off automatic player-first retry; verify
   the selective exceptions disappear, and reload. If the warning still
   prevents playback, report the actual toolbar engine status, ad field
   count, and the warning screenshot. Manual full pause is available but
   deliberately allows ads; no claim that it solves ad-free playback.
7. Mark any warning or ad never observed as unobserved, not pass.

## Deterministic local two-origin tests

With Python available, open a command prompt in the ShieldBlock folder:

```sh
python tests/manual/serve-smoke.py
```

Open http://localhost:8765/network-smoke-test.html and follow its instructions.
The server listens locally on 127.0.0.1:8765 and :8766 only.

- Save the supplied custom rule; run both probes. The ad probe should fail,
  the content probe should load, and the network match counter should rise.
- Use the toolbar to pause on the current site and reload. Both probes should
  load. Re-enable it and reload.
- Repeat from http://127.0.0.1:8765/network-smoke-test.html. Allowlist localhost
  only and verify 127.0.0.1 stays filtered. These are separate hostnames, not
  external real-world websites.
- Try an unsupported custom rule and verify the previous rules stay active.
- Remove the test rule and test allowlist entries afterward.
- Open http://localhost:8765/popup-smoke-test.html. The optional newsletter and
  advertisement dialogs should close, while the subscription gate and
  privacy-choices dialogs remain. Use their close controls manually.
- Open http://localhost:8765/cosmetic-smoke-test.html. Check that only the intended
  orange banner and ad slot disappear, and use the toolbar to verify the
  current hidden-element count. Insert a new synthetic ad, verify the count
  rises, and turn Page ad hiding off to restore the elements. Normal content,
  the video element and the subscriber gate must remain.
- Check that network counts and cosmetic counts are separate. The local
  network probe should increase the session, tab and all-time network totals;
  restarting Chrome should preserve the all-time total only.
- Stop the local server with Ctrl+C.

## Live website checks

These are proposed tests, not completed results. Use websites you already
visit; don't enter credentials or subscribe just to run tests.

| Website / type | Verify |
|---|---|
| Amazon Prime Video (amazon.com / primevideo.com) | Test playback with the new filter OFF first. Enable only the experimental Prime Video ad filter; reload and verify normal playback, seeking, captions and audio before/during/after an actual ad break. Try mute independently and verify audio restores. If playback fails, disable the new filter and reload. |
| YouTube | Watch a normal video, pause/seek, inspect banner/skip behavior, optionally test experimental filter separately. |
| Twitch or Kick | Play a live stream several minutes, including an ad break if it occurs; verify stream returns and chat works. |
| Vimeo or another normal video host | Playback and seek still function. |
| News website with optional marketing dialog | Optional dismiss control works; actual subscription gates are not removed. |
| An ordinary ad-supported website | Banner/tracker filtering, navigation, and ability to allowlist temporarily. |

Record actual observations, including ad appearances, playback failures,
unsupported cases and whether compatibility mode restores playback. Do not
count absence of an ad as proof of blocking if the site served no ad.
Compare Chrome Task Manager (Shift+Esc) across an idle ordinary page and
video page with only ShieldBlock enabled; record CPU/memory if a benchmark
is desired. No benchmark was run in this build.
