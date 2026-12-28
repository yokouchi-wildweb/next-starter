# DOWNSTREAM NOTICE id:20261228-213938-upstream-tests-polaris
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:main | commit:(this commit)
date: 2026-12-28T21:39:38+09:00
severity: info
checkpoint: upstream-tests-polaris
change: three upstream tests that failed on upstream main itself are fixed (tests only, no runtime change). scripts/runner/task/discover.test.ts: the exact dry-run table covers kind task only; migrations (run once, then deleted) are out, so messaging:overrides-to-simple no longer breaks it. src/domains/core/legal/legal.test.ts: the privacy example shape includes section external-login (added by 221f4832b); src/domains/core/legal/examples/CHANGELOG.md has its line. src/lib/google/connectionProvider/createGoogleConnectionProvider.test.ts: auth_time is read once (two now() reads compared exactly failed across a second boundary)
why: the Polaris line (boardgame-site) could not make a safe point at upstream 65a970079 because of these tests; the 12-28 migration and privacy changes shipped without the tests that read them being updated
required_actions: none
verify: a fork whose safe point stopped on these three tests passes them after taking this segment
manual_steps: -
refs: scripts/runner/task/discover.test.ts; src/domains/core/legal/legal.test.ts; src/domains/core/legal/examples/privacy.ts; src/domains/core/legal/examples/CHANGELOG.md; src/lib/google/connectionProvider/createGoogleConnectionProvider.test.ts
notes: the privacy example (LEGAL_EXAMPLES.privacy) gained section external-login (sign-in with an external account: what is received, what the email is used for) and a collected-data line (221f4832b). A fork showing the sample text gets it as is; a fork with its own privacy text (own in src/config/domains/legal.config.ts) decides whether to take it in — never edit the example
