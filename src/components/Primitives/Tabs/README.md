# Primitives/Tabs

## Overview

- タブ（radix-ui）。完成品は `Navigation/PageTab`・`Navigation/StateTabs`・`Overlays/TabbedModal`。
- 使う時・直す時の決まり(入口・radix-ui・完成品が先・data-slot の約束)は札 .claude/rules/items/components/Primitives.md にある。この README は部品の説明と印の一覧

## Extension

- fork の CSS は下の一覧の印 `[data-slot="<名前>"]` を狙う。印の数と名前は部品のファイルの物と一致する

### data-slot の一覧

- `tabs` — `Tabs` の根
- `tabs-scroller` — `TabsScroller`（`TabsList` を包む横送りの箱。入りきらない列を送り、選んだタブを見える所へ寄せる。入りきらないタブは名前の頭から見せる。Radix の列を使わないタブ（`PageTab` の `UnderlineTabs`）も自分の列をこれで包み、列に `min-w-max` を付ける）
- `tabs-list` — `TabsList`
- `tabs-trigger` — `TabsTrigger`
- `tabs-content` — `TabsContent`

## Verification

- 一覧と部品のファイルの印の照合: `pnpm test src/components/Primitives/slots.test.mjs`
