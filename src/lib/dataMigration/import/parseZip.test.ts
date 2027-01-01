// parseZip の検査(サーバーで ZIP を丸ごと受け取る経路): 中のファイルが壊れていれば、adm-zip の生の失敗を投げずに断る。
// 実行: pnpm test src/lib/dataMigration/import/parseZip.test.ts
import { afterEach, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";

import { parseZip } from "./parseZip";

const MANIFEST = JSON.stringify({ version: "1.0", domain: "sample", exportedAt: "", totalRecords: 2, chunkCount: 2, fields: [] });
async function zipOf(compression: "STORE" | "DEFLATE"): Promise<Buffer> {
  const zip = new JSZip();
  zip.file("manifest.json", MANIFEST);
  for (const n of [1, 2]) {
    zip.file(`chunk_00${n}/data.csv`, `id,name\n${Array.from({ length: 40 }, (_, i) => `id-${n}-${i},name ${n * i}`).join("\n")}\n`);
    zip.file(`chunk_00${n}/assets/photo/a.png`, `${"image ".repeat(20)}${n}`);
  }
  return zip.generateAsync({ type: "nodebuffer", compression });
}

let log: ReturnType<typeof mock.method>;
beforeEach(() => {
  log = mock.method(console, "error", () => {});
});
afterEach(() => log.mock.restore());

for (const compression of ["STORE", "DEFLATE"] as const) {
  test(`${compression}: 傷の無い物は読め、CSV・同梱ファイルの傷と途中で切れた物は INVALID_ZIP`, async () => {
    const whole = await zipOf(compression);
    const good = parseZip(whole, "sample");
    assert.ok(good.success);
    assert.deepEqual(good.chunks.map((c) => [c.chunkName, c.assets.size]), [["chunk_001", 1], ["chunk_002", 1]]);

    const damaged = ["chunk_002/data.csv", "chunk_002/assets/photo/a.png"].map((name) => {
      const hurt = Buffer.from(whole);
      hurt[whole.indexOf(name) + name.length + 12] ^= 0x15;
      return hurt;
    });
    for (const content of [...damaged, whole.subarray(0, Math.floor(whole.length * 0.6))]) {
      assert.deepEqual(parseZip(content, "sample"), {
        success: false,
        error: "ZIP ファイルを読めません（壊れているか、ZIP ではありません）",
        code: "INVALID_ZIP",
      });
    }
    assert.equal(log.mock.callCount(), 3, "生の失敗はサーバーの記録に残る");
  });
}
