# DOWNSTREAM NOTICE id:20261228-220000-provider-neutral-texts
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261111-131531-backend-auth.1-s02 | commit:(this commit)
date: 2026-12-28T22:00:00+09:00
severity: info
checkpoint: provider-neutral-texts
change: upstream default texts no longer name fixed providers (each project uses its own): auth connectionsDisplay.texts.pageDescription 「LINE・Googleなど外部アカウントを接続」 → 「外部サービスのアカウントを連携」 (also the my-page menu card's description); the messaging category loginAdded description 「外部のアカウント(LINE・X・Google など)をログインの方法として足した時のお知らせ」 → 「外部サービスのアカウントをログインの方法として連携した時のお知らせ」; the message loginAdded placeholder provider description 「ログインの方法として足した外部のアカウントの提供元(LINE など)」 → 「ログインの方法として連携した外部サービスの名前」
why: sheet 04 of the backend-auth council (order 51, D144)
required_actions:
1. none — a fork that wants its own wording (e.g. naming the providers it uses) sets `connectionsDisplay: { texts: { pageDescription: "…" } }` in src/config/domains/auth.config.ts
verify: -
manual_steps: -
refs: src/domains/core/auth/config.ts, src/domains/core/auth/plugs/messagingCategories/loginAdded.ts, src/domains/core/auth/plugs/messages/loginAdded.ts, council 20261111-131531-backend-auth sheet 04 order 51
notes: env and keys unchanged
