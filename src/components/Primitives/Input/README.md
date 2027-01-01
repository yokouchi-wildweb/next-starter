# Primitives/Input

## Overview

- 1 行の入力 `Input` と複数行の `Textarea`。完成品は `components/Input`（`Input` / `Textarea` / `FileInput` …）。
- 使う時・直す時の決まり(入口・radix-ui・完成品が先・data-slot の約束)は札 .claude/rules/items/components/Primitives.md にある。この README は部品の説明と印の一覧

## API

- `useTypedBeforeReady(outerRef, current, onChange)` → `{ ref, shown }`: 素の `<input>` / `<textarea>` を自分で書く部品が、準備の前に入った値を引き継ぐ hook。`ref` を欄に付け、`shown` を `value`(checkbox は `checked`)に渡す。`Input` / `Textarea` は中で使っているので要らない

## Extension

- fork の CSS は下の一覧の印 `[data-slot="<名前>"]` を狙う。印の数と名前は部品のファイルの物と一致する

### data-slot の一覧

- `input` — `Input` の `<input>`
- `textarea` — `Textarea` の `<textarea>`

## Internals

### 準備の前に入った値の引き継ぎ

- 画面が出てから script の準備が終わるまでに入った値(打った文字・ブラウザが入れた値・押したスイッチ)は、そのままだと React が次の描画でサーバーの値に書き戻して消す
- `useTypedBeforeReady.ts` が hydration の時に今の値とサーバーの HTML の値を比べ、違えばその値を出し続けたまま、欄の `onChange` を 1 回だけ呼ぶ。打った時と同じ口なので、絞り込み・変更あり・離脱の守り・即時の保存も打った時と同じに動く
- 引き継がない物: `hidden`・`file`・`radio`・制御でない欄(`value` / `checked` を渡さない)・サーバーの値が入った `Textarea`(React が hydration の中で先に書き戻す)
- client だけで出た欄は値の比較 1 回だけ(描画は増えない)
- blur で動く処理(日付の形をそろえる・自動保存)は、準備の前に欄を離れていれば、次に離れた時に動く
- React の実験版は同じ働きを持つ(`queueChangeEvent`)。ふつうの版に入ったら、この hook を消す

## Verification

- 引き継ぎ: `pnpm test src/components/Input/typedBeforeReady.render.test.tsx`(棚の欄ごと)。フォームは `src/lib/formSuite/`、ログインは `src/domains/core/auth/components/` の同じ名前のテスト
- 一覧と部品のファイルの印の照合: `pnpm test src/components/Primitives/slots.test.mjs`
