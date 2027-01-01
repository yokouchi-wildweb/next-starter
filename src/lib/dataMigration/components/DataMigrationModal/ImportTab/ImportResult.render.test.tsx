// ImportResult の検査: 途中で止まった時に、入ったチャンク・入っているかもしれないチャンク・入っていないものを分けて出し、
// 取り込み直した時の行の扱いを正しく案内する。
// 実行: pnpm test src/lib/dataMigration/components/DataMigrationModal/ImportTab/ImportResult.render.test.tsx
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { ChunkResult, ImportResultData } from "../types";
import { ImportResult } from "./ImportResult";

const ok = (n: number, domain = "sample"): ChunkResult => ({ chunkName: `chunk_00${n}`, domain, success: true, recordCount: 100 });
const ng = (n: number, extra: Partial<ChunkResult> = {}): ChunkResult => ({
  chunkName: `chunk_00${n}`,
  domain: "sample",
  success: false,
  recordCount: 0,
  error: "だめ",
  ...extra,
});
function text(chunkResults: ChunkResult[], rest: Partial<ImportResultData> = {}): string {
  const written = chunkResults.filter((c) => c.success);
  const result: ImportResultData = {
    totalRecords: written.length * 100,
    successfulChunks: written.length,
    failedChunks: chunkResults.length - written.length,
    chunkResults,
    ...rest,
  };
  return renderToStaticMarkup(createElement(ImportResult, { result })).replace(/<[^>]+>/g, "|");
}

const ADVICE =
  "原因を直して取り込み直してください。ID のある行は上書きされ、二重には入りません。ID の無い行はもう一度追加されるので、二重になることがあります。";

test("断られて止まった: 入ったチャンクの一覧、入っていないもの、取り込み直しの案内", () => {
  const out = text([ok(1), ok(2), ng(3)], { notRunChunks: [{ domain: "sample", chunkName: "chunk_004" }] });
  assert.ok(out.includes("DB に入ったチャンク: chunk_001、chunk_002"), out);
  assert.ok(out.includes("入っていないもの: 失敗した 1チャンク + 流さなかった 1チャンク"), out);
  assert.ok(out.includes(ADVICE), out);
  assert.ok(!out.includes("入っているかもしれない"), out);
});

test("返事が届かなかった: 入っているかもしれないものに出し、入っていないものには数えない", () => {
  const lost = ng(3, { maybeWritten: true });
  const last = text([ok(1), ok(2), lost]);
  assert.ok(last.includes("入っているかもしれないもの: chunk_003（サーバーの返事が届きませんでした）"), last);
  assert.ok(!last.includes("入っていないもの"), last);
  const more = text([ok(1), ok(2), lost], { notRunChunks: [{ domain: "sample", chunkName: "chunk_004" }] });
  assert.ok(more.includes("入っていないもの: 流さなかった 1チャンク"), more);
});

test("複数のドメイン: チャンクにドメインの名前を付ける。最初で止まれば入ったチャンクの一覧は出さない", () => {
  assert.ok(text([ok(1, "category"), ok(1), ng(2)], { isMultiDomain: true }).includes("DB に入ったチャンク: [category] chunk_001、[sample] chunk_001"));
  assert.ok(!text([ng(1)]).includes("DB に入ったチャンク"));
});

test("全部成功: 一覧も案内も出さない", () => {
  const out = text([ok(1), ok(2)]);
  assert.ok(out.includes("インポート完了"), out);
  assert.ok(!out.includes("DB に入ったチャンク") && !out.includes("取り込み直し"), out);
});
