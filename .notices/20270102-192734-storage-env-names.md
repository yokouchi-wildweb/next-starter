# DOWNSTREAM NOTICE id:20270102-192734-storage-env-names
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261106-115003-fork-init-redesign.1-setup | commit:- (this commit)
date: 2027-01-02T19:27:34+09:00
severity: action-required
checkpoint: storage-env-names
change: (1) pnpm ops storage setup, once both buckets are in place, writes STORAGE_PUBLIC_BUCKET, STORAGE_PRIVATE_BUCKET and NEXT_PUBLIC_STORAGE_PUBLIC_BASE_URL into the target env file (default .env.development): empty or absent lines only, set values are never changed, --dry-run writes nothing. For production it writes nothing and prints the missing names with the one command that takes them (pnpm ops vercel env-add on a linked checkout, else pnpm ops setup env-production). (2) The setup service gcs also names NEXT_PUBLIC_STORAGE_PUBLIC_BASE_URL, so pnpm ops setup status shows ファイル保管 as 未設定 while it is missing.
why: without the base URL public images resolve to null and are not shown, and no tool said so
required_actions:
1. `pnpm ops setup status` → the gcs line does not name NEXT_PUBLIC_STORAGE_PUBLIC_BASE_URL → nothing to do
2. it does, and the buckets exist → `pnpm ops storage setup -- --origin <every origin already in the buckets' CORS>` fills the development file | production → pass the lines it prints at the end (needs the user's /allow evp)
3. the buckets do not exist yet → nothing now: /splice covers it when storage is set up
verify: `pnpm ops setup status` no longer names NEXT_PUBLIC_STORAGE_PUBLIC_BASE_URL
manual_steps: -
refs: scripts/operations/storage/setup.ts, scripts/operations/storage/lib.envNames.ts, scripts/operations/storage/README.md, src/lib/storage/plugs/setupServices/gcs.ts, docs/setup/services/gcs.md
notes: names read (never values) on 2027-01-02: oripa-do, pandora and TriQ have all three in both files and on Vercel; boardgame-site has all three in .env.development and no .env.production here; next-vnx and 88-base have none of the three. The URL is embedded at build time: restart the development server after it is written.
