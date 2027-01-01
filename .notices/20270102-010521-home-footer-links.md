# DOWNSTREAM NOTICE id:20270102-010521-home-footer-links
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261026-152333-shared-shelf.4r | commit:- (this commit)
date: 2027-01-02T01:05:21+09:00
severity: info
checkpoint: home-footer-links
resolves: 20270102-004047-home-footer-links-covered
change: src/components/Layout/FullScreen.tsx: `layer="background"` is for show only and takes no press (pointer-events-none) | every other layer and the default are unchanged | the look is unchanged
why: on the default home page (StarterHomeScreen) the background FullScreen covers the whole viewport and lay over the user footer, so its three legal links (terms, privacy policy, trade law) could not be pressed by mouse or touch
required_actions: none
verify: on / at 375 and 1280 the footer links open their pages (only when your page.tsx shows StarterHomeScreen)
manual_steps: -
refs: src/components/Layout/README.md (FullScreen), .claude/rules/items/components/Layout.md (fullscreen_background)
notes: a pressable child inside a background FullScreen needs `pointer-events-auto` (on the child or in className) | on 2027-01-02 none of the six forks had one: 88-base, triq, boardgame-site, next-vnx, oripa-do, pandora | of them only next-vnx shows StarterHomeScreen
