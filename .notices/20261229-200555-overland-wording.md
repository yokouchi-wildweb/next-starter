# DOWNSTREAM NOTICE id:20261229-200555-overland-wording
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:main | commit:(this commit)
date: 2026-12-29T20:05:55+09:00
severity: info
checkpoint: overland-wording
resolves: 20261229-174305-page-segment-config-guidance, 20261229-183215-styles-readme-frame-marks, 20261229-183937-user-menu-items-order-required, 20261229-192319-incoming-comment-section-names, 20261229-195850-page-authz-guard-wording
change: docs, comments and one lint message only, no behavior change. src/app/(user)/_screen/README.md: page.tsx may export only viewport / preferredRegion / maxDuration (never metadata, its own generateMetadata or dynamic), and the sample line re-exports generateMetadata. src/styles/README.md: frame.css reads data-frame-hide / data-frame-fill on the per-part wrapper [data-frame-part] in the user frame and on the outer [data-frame-root] in the admin frame. userMenuItems: `export const order = <number>` is required on every item (the point declares order "declared"; pnpm generate extensions stops without it) — src/app/(user)/_layout/README.md, the UserMenuPlugItem example, and the placement line of notice 20261123-024519-user-menu-items. .claude/skills/flux/incoming.mjs head comment names the SKILL.md sections INCOMING TOOL / SEGMENT CONTENTS. The page-authz error message and comments (eslint-rules/page-authz.mjs, eslint.config.core.mjs, src/lib/screens/routeMap.mjs) name the range guard as <Guard>{children}</Guard> of the neighbouring guard.ts instead of guard()
why: the Overland line (88-base) followed the stale lines while taking in cc-enable, cc-shell-frame, user-menu-items and cc-dev-instant
required_actions: none
verify: -
manual_steps: -
refs: .claude/rules/core/screens.md segment_config; src/styles/core/frame.css head comment; src/app/(user)/_layout/extensionPoints.ts (userMenuItems order "declared"); scripts/structure/extensions/plugs.mjs; src/lib/screens/README.md (<Guard>)
notes: the wallet page.tsx files (src/app/(user)/(protected)/wallet/page.tsx, [slug]/page.tsx, [slug]/history/page.tsx) still carry 「metadata / dynamic 等のページ設定もこのファイルに書いてよい」: a switched route's page.tsx is downstream-owned, so upstream leaves it; that line is stale (only viewport / preferredRegion / maxDuration may be exported, lint segment-config/cc-incompatible) and a fork may correct its own copy
