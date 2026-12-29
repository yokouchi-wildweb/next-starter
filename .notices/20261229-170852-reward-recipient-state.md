# DOWNSTREAM NOTICE id:20261229-170852-reward-recipient-state
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:main | commit:(this commit)
date: 2026-12-29T17:08:52+09:00
severity: action-required
checkpoint: reward-recipient-state
resolves: 20261229-165750-reward-to-withdrawn-recipient
change: the referral reward (referralReward fulfillReward) and the coupon attribution reward (couponAttributionReward grantAttributionReward) no longer grant to a recipient who is missing, soft-deleted, withdrawn or banned. The row records status skipped with the reason (referral_rewards.metadata.skipReason, coupon_attribution_rewards.failure_reason); referral reward handlers are not called, so their wallet grants and notices stop too. suspended / security_locked / inactive / pending recipients still receive. New public read userService.grantBlockOf(userId, tx?) → "missing" | "deleted" | "withdrawn" | "banned" | null (src/domains/core/user/services/server/finders/grantBlockOf.ts). Enums referralReward_status_enum and coupon_attribution_reward_status gain 'skipped'. Result types widen: FulfillResult adds reasons "already_skipped" and "recipient_blocked" (with reward); GrantAttributionRewardResult adds { status: "skipped", reason: "recipient_blocked", reward }; retryAttributionReward throws 409 for a skipped row
why: rewards credited while the recipient was withdrawn stayed in the wallet and a returning user (same email) could spend them (pandora production: 10 users, 17 grants, 12,400 coins)
required_actions:
1. [user-run] pnpm db:push (2 statements: ALTER TYPE "public"."coupon_attribution_reward_status" ADD VALUE 'skipped'; ALTER TYPE "public"."referralReward_status_enum" ADD VALUE 'skipped') — before the code runs against the DB, else a skip write fails with an invalid enum value
2. code of your own that switches on FulfillResult.reason or GrantAttributionRewardResult (exhaustive switch, a never check) or calls retryAttributionReward on any row: handle the new skipped cases (find: `git grep -nE "already_fulfilled|recipient_blocked|retryAttributionReward|couponAttributionRewardService.retry" -- src ':!src/domains/core'`); none → nothing to do
verify: pnpm db:push:check reports no statement; pnpm typecheck passes
manual_steps: -
refs: src/domains/core/user/services/server/finders/grantBlockOf.ts; src/domains/core/referralReward/services/server/wrappers/fulfillReward.ts; src/domains/core/couponAttributionReward/services/server/grant.ts; src/domains/core/referralReward/README.md; src/domains/core/couponAttributionReward/README.md
notes: no clawback, reversal or re-grant mechanism: rewards already granted stay as they are (the operations side decides), and a skipped row is never granted later even if the user returns. Reward handlers in your own domain (plugs/referralRewardRewardHandlers) need no change
