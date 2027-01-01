# DOWNSTREAM NOTICE id:20270101-230523-no-random-in-prerender
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261026-152333-shared-shelf.4r | commit:- (this commit)
date: 2027-01-01T23:05:23+09:00
severity: info
checkpoint: no-random-in-prerender
resolves: 20270101-122735-seamless-av-hydration-418
change: (1) MediaUploaderMulti (@/lib/mediaInputSuite) gives the rows of initialUrls fixed ids on the first draw, props unchanged | (2) /demo/seamless-av gives its first slots fixed ids | (3) src/lib/screens/README.md (Internals): a client part of a public page does not read the clock or a random value while drawing, first values of useState / useMemo included
why: a random or clock read while Next prepares a public page at build time drops the start tag of an outer element from the HTML: React #418 (args HTML) on every load of the production build, and the page is drawn again. Seen on /demo/seamless-av; the uploader did the same on a public page with initialUrls
required_actions: none
verify: `pnpm test src/lib/mediaInputSuite/components/initialRowIds.render.test.tsx` passes
manual_steps: -
refs: src/lib/screens/README.md (Internals), src/lib/mediaInputSuite/components/MediaUploaderMulti.tsx, node_modules/next/dist/docs/01-app/03-api-reference/04-functions/io.md
notes: optional look at your own code: a "use client" part on a public page whose loader has no load (or shell: true) that reads Date.now(), new Date(), Math.random(), crypto.randomUUID() or uuid while drawing → a fixed first value, the real one in a press or an effect | lint react-hooks/purity catches only direct Date.now() / Math.random(), not new Date(), crypto.randomUUID(), uuid, a useState initializer or a call through another function | behind the login, or on a page whose load reads the DB, it does not happen | next dev does not show it, only next build + next start does
