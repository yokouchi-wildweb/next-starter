# DOWNSTREAM NOTICE id:20261228-190508-override-list-meta
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261108-120538-system-messaging-templates.4 | commit:(this commit)
date: 2026-12-28T19:05:08+09:00
severity: info
checkpoint: override-list-meta
change: message definitions (defineMessage) take an optional `description` = when the message is sent, written in the user's words (D247, D240); the admin system-message list (/admin/messaging/overrides) shows it under the name, and for messages with saved edits the last edit time and editor (「最終編集 <日時> <人>」). The upstream 14 messages all carry one. `description` is an override key (<name>.override.ts). AdminOverrideMessageSummary gained description / lastEditedAt / lastEditedBy; new data-slot override-message-description
why: fork messages show no description line until they write one
required_actions: none
verify: -
manual_steps: -
refs: src/lib/messaging/definition/types.ts; src/lib/messaging/README.md (description); src/domains/core/messaging/components/AdminMessageOverrideList/index.tsx; council 20261108-120538-system-messaging-templates sheet 09 (order 29)
notes: optional for forks: add `description: "<…したとき>"` to your own definitions to show it in the list; an empty string fails validateMessageDefinition (empty_description). A fork that builds its own list from listMessageOverrides gets the three new fields
