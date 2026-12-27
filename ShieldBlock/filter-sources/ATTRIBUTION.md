# EasyList and EasyPrivacy attribution

Source: the EasyList authors, https://easylist.to/
- EasyList: https://easylist.to/easylist/easylist.txt
- EasyPrivacy: https://easylist.to/easylist/easyprivacy.txt
- Both snapshot versions: 202612201409 (December 20, 2026, 14:09 UTC)
- Original source text, including upstream metadata, is included here.
- Upstream licensing: https://easylist.to/pages/licence.html
- The source lists and derived JSON data are provided under Creative Commons
  Attribution-ShareAlike 3.0 Unported:
  https://creativecommons.org/licenses/by-sa/3.0/

Modifications: the extension compiles supported network syntax to Chrome MV3
DNR rules, groups equivalent host-only rules in requestDomains chunks, filters
unsupported/unsafe modifiers, and extracts the supported cosmetic-selector
subset and site exceptions. Reproduce the packaged snapshot from the
ShieldBlock directory using:

    node scripts/build-snapshot.mjs filter-sources/easylist.txt filter-sources/easyprivacy.txt

This attribution covers the list data and its derivatives, not a claim of
affiliation with EasyList or EasyPrivacy.
