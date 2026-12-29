# DOWNSTREAM NOTICE id:20261229-163202-role-ops-test-fork-profile
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:main | commit:(this commit)
date: 2026-12-29T16:32:02+09:00
severity: info
checkpoint: role-ops-test-fork-profile
change: scripts/structure/role/tests/ops.test.mjs no longer fails in a fork that holds the user profile registration (src/domains/core/userProfile/entities/userProfile/, since relay-profile-registration). The copy is set to the test's premise first (what the test adds — the user profile registration and its base, core role overrides of user / debugger, roles auditor / zeta — is removed from the copy and the role lists regenerated), and the two long tests clean up in finally, so one failure does not take the next test down. Tests only, no tool change
why: in pandora and oripa-do the test failed every run: :101 「表の一式はロールの生成器が書かない」 (the fork's drizzle.ts was in the copy) and :229 kept 'auditor' at the end of the role list (left by the first failure)
required_actions: none
verify: a fork whose pnpm test or safe point stopped on these two passes them after taking this segment
manual_steps: -
refs: scripts/structure/role/tests/ops.test.mjs (toPremise, ADDED_BY_TESTS); .claude/rules/core/scripts.md tests fork_values
notes: nothing to do in a fork; the fork's own registration and overrides in the real tree are untouched (only the test's temporary copy changes)
