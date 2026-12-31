// 取り込みの失敗の文の検査(DB なし。書き込みの失敗は偽物): 画面へ返す文に SQL・値・ライブラリの生の文が無く、
// どの列が・なぜ、が日本語で残る。原因の全部はサーバーの記録に出る。
// 実行: pnpm test src/lib/dataMigration/import/importFailure.test.ts

import { afterEach, before, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import AdmZip from "adm-zip";
import { z } from "zod";

import * as drizzle from "@/lib/drizzle";
import { DomainError } from "@/lib/errors";

import type { DataMigrationMediaResolver } from "../media";

/** 偽の DB: 取引はそのまま流し、中間表への挿入は insertError で失敗する */
let insertError: unknown;
const fakeDb = {
  transaction: async (run: (tx: unknown) => unknown) => run({}),
  insert: () => ({ values: () => ({ onConflictDoNothing: async () => Promise.reject(insertError) }) }),
};
mock.module("@/lib/drizzle", { namedExports: { ...drizzle, db: fakeDb } });

let handleConstraintError: typeof import("@/lib/crud/server").handleConstraintError;
let exportData: typeof import("../export").exportData;
let importData: typeof import(".").importData;
let importChunk: typeof import("./importChunk").importChunk;
let importServiceChunk: typeof import("./importChunk").importServiceChunk;
let parseZip: typeof import("./parseZip").parseZip;
before(async () => {
  ({ handleConstraintError } = await import("@/lib/crud/server"));
  ({ exportData } = await import("../export"));
  ({ importData } = await import("."));
  ({ importChunk, importServiceChunk } = await import("./importChunk"));
  ({ parseZip } = await import("./parseZip"));
});

const SECRET = "taro@example.com";
/** drizzle の失敗: 文は SQL と値、cause が PostgreSQL の失敗 */
const dbError = (code: string, extra: object = {}) =>
  new Error(`Failed query: insert into "samples" ("name") values ($1)\nparams: ${SECRET}`, {
    cause: Object.assign(new Error("pg message"), { code, detail: `Failing row contains (${SECRET}).`, hint: "hint", ...extra }),
  });

let logged: ReturnType<typeof mock.method>;
beforeEach(() => {
  logged = mock.method(console, "error", () => {});
});
afterEach(() => logged.mock.restore());
const logText = () => logged.mock.calls.map((call) => call.arguments.map(String).join(" ")).join("\n");

const media: DataMigrationMediaResolver = {
  putAsset: async () => {
    throw new Error("connect ECONNREFUSED storage.googleapis.com");
  },
  copy: async () => {
    throw new DomainError("複製元のファイルが見つかりません", { status: 404 });
  },
  resolveExportUrl: async () => null,
};

/** bulkUpsert が fail で失敗するサービスへの取り込みの文 */
async function chunkError(fail: () => unknown, csvContent = "id,name,createdAt\n,a,\n"): Promise<string> {
  const service = {
    bulkUpsert: async () => {
      throw fail();
    },
  };
  const result = await importServiceChunk(service, { chunkName: "chunk_001", csvContent, media });
  assert.equal(result.success, false);
  return result.success ? "" : result.error;
}

/** CRUD の書き込みを通った後の失敗(制約違反は DomainError に変わる) */
const throughCrud = (error: unknown) => () => {
  try {
    handleConstraintError(error, "write");
  } catch (converted) {
    return converted;
  }
};

describe("チャンクの書き込みの失敗", () => {
  const cases: [string, () => unknown, string][] = [
    ["NOT NULL(列の名前つき)", throughCrud(dbError("23502", { column: "name" })), "必須の項目が空です（列: name）"],
    ["NOT NULL(列は CSV の見出しの書き方)", throughCrud(dbError("23502", { column: "created_at" })), "必須の項目が空です（列: createdAt）"],
    ["NOT NULL(CSV に無い列)", throughCrud(dbError("23502", { column: "owner_id" })), "必須の項目が空です（列: owner_id）"],
    ["外部キー", throughCrud(dbError("23503")), "参照先のレコードが存在しません"],
    ["一意", throughCrud(dbError("23505")), "この値は既に使用されています"],
    ["uuid の形の誤り", () => dbError("22P02"), "データベースに書き込めませんでした。CSV の値を確かめてください"],
    ["長すぎる値", () => dbError("22001"), "データベースに書き込めませんでした。CSV の値を確かめてください"],
    ["表が無い(値のせいではない)", () => dbError("42P01"), "データベースに書き込めませんでした"],
    ["DB につながらない(SQLSTATE が無い)", () => new Error("Failed query", { cause: Object.assign(new Error("x"), { code: "EPIPE" }) }), "取り込みに失敗しました（原因はサーバーの記録にあります）"],
    ["不具合", () => new TypeError("Cannot read properties of undefined"), "取り込みに失敗しました（原因はサーバーの記録にあります）"],
    ["Error でない物", () => "boom", "取り込みに失敗しました（原因はサーバーの記録にあります）"],
    ["サービスの文", () => new DomainError("この名前は使えません"), "この名前は使えません"],
    [
      "zod",
      () => z.object({ price: z.number(), name: z.string() }).safeParse({ price: "x" }).error,
      "値が正しくない列があります: price、name",
    ],
  ];
  for (const [name, fail, expected] of cases) {
    test(name, async () => {
      assert.equal(await chunkError(fail), expected);
    });
  }

  test("SQL・値・detail はサーバーの記録にだけ残る(DomainError に変わった後も)", async () => {
    const text = await chunkError(throughCrud(dbError("23502", { column: "name" })));
    assert.doesNotMatch(text, /Failed query|example\.com|hint/);
    assert.match(logText(), /Failed query/);
    assert.match(logText(), /Failing row contains/);
  });
});

test("CSV が読めない: 日本語の文と行。生の文は記録に残る", async () => {
  const text = await chunkError(() => new Error("届かない"), 'id,name\n1,"a\n2,b\n');
  assert.match(text, /^data\.csv を読めません（CSV の形が正しくありません。\d+ 行目の近く）$/);
  assert.match(logText(), /Quote Not Closed/i);
});

test("メディアの値: 行・列・値は残り、理由は見せる文を持つ失敗だけ", async () => {
  const service = { storageFields: [{ name: "photo", purpose: "x.photo" }], bulkUpsert: async () => ({ results: [] }) };
  const run = async (photo: string) => {
    const result = await importServiceChunk(service, {
      chunkName: "chunk_001",
      csvContent: `id,photo\n,${photo}\n`,
      assets: new Map([["photo/a.png", new Uint8Array([1])]]),
      media,
    });
    return result.success ? "" : result.error;
  };
  assert.equal(await run("assets/photo/a.png"), "データ行 1: photo: 同梱ファイルを保存できません（値: assets/photo/a.png）");
  assert.match(logText(), /ECONNREFUSED/);
  const ref = "storage://pub/x.photo/01920000-0000-7000-8000-000000000001.png";
  assert.equal(await run(ref), `データ行 1: photo: 複製できません（複製元のファイルが見つかりません）（値: ${ref}）`);
});

describe("中間表(CRUD のサービスを通らない)", () => {
  const run = async (error: unknown) => {
    insertError = error;
    const result = await importChunk({
      domain: "sample_to_sample_tag",
      chunkName: "chunk_001",
      csvContent: "sampleId,sampleTagId\n1,\n",
      domainType: "junction",
      media,
      services: async () => undefined,
      junctionTables: async () => ({}) as never,
    });
    return result.success ? "" : result.error;
  };
  test("親の行が無い・キーが空・ほかの DB の失敗", async () => {
    assert.equal(await run(dbError("23503")), "参照先のレコードが存在しません");
    assert.equal(await run(dbError("23502", { column: "sample_tag_id" })), "必須の項目が空です（列: sampleTagId）");
    assert.equal(await run(dbError("22P02")), "データベースに書き込めませんでした。CSV の値を確かめてください");
  });
});

describe("書き込む前の断り", () => {
  const zipOf = (files: Record<string, string>) => {
    const zip = new AdmZip();
    for (const [name, content] of Object.entries(files)) zip.addFile(name, Buffer.from(content));
    return zip.toBuffer();
  };
  const manifest = (extra: object = {}) =>
    JSON.stringify({ version: "1.0", domain: "sample", exportedAt: "x", totalRecords: 1, chunkCount: 1, fields: [], ...extra });
  const zipError = (buffer: Buffer) => {
    const result = parseZip(buffer, "sample");
    return result.success ? "" : result.error;
  };
  const inject = { media, junctionTables: async () => undefined };

  test("ZIP と manifest", () => {
    assert.equal(zipError(Buffer.from("not a zip")), "ZIP ファイルを読めません（壊れているか、ZIP ではありません）");
    assert.equal(zipError(zipOf({ "a.txt": "a" })), "manifest.json が見つかりません");
    assert.equal(zipError(zipOf({ "manifest.json": "{" })), "manifest.json を読めません");
    assert.equal(zipError(zipOf({ "manifest.json": "{}" })), "manifest.json の内容が正しくありません");
    assert.equal(zipError(zipOf({ "manifest.json": manifest({ domain: "other" }) })), "ドメインが一致しません: other !== sample");
    assert.match(zipError(zipOf({ "manifest.json": manifest() })), /チャンクのフォルダー/);
    assert.match(zipError(zipOf({ "manifest.json": '{"version":"1.1"}' })), /v1\.1/);
  });

  test("ドメイン・件数の上限(取り込みと書き出し)", async () => {
    const service = { bulkUpsert: async () => ({ results: [] }) };
    const importError = async (services: () => Promise<unknown>, zipBuffer: Buffer = Buffer.alloc(0)) => {
      const result = await importData({ domain: "sample", zipBuffer, services: services as never, ...inject });
      return result.success ? "" : result.error;
    };
    assert.equal(await importError(async () => undefined), "ドメインが見つかりません: sample");
    assert.equal(await importError(async () => ({})), "このドメインは取り込みに対応していません: sample");
    const tooMany = zipOf({ "manifest.json": manifest({ totalRecords: 9_999_999 }), "chunk_001/data.csv": "id\n" });
    assert.match(await importError(async () => service, tooMany), /^件数が上限を超えています（上限 \d+ 件、9999999 件以上あります）$/);

    const exportError = async (exported: unknown) => {
      const result = await exportData({
        domain: "sample",
        selectedFields: ["id"],
        includeImages: false,
        services: (async () => exported) as never,
        domainConfigs: (() => undefined) as never,
        ...inject,
      });
      return result.success ? "" : result.error;
    };
    assert.equal(await exportError(undefined), "ドメインが見つかりません: sample");
    assert.equal(await exportError({}), "このドメインは書き出しに対応していません: sample");
    assert.match(
      await exportError({ searchWithDeleted: async () => ({ results: Array.from({ length: 100 }, () => ({ id: "1" })) }) }),
      /^件数が上限を超えています（上限 \d+ 件、\d+ 件以上あります）$/,
    );
    assert.equal(await exportError({ searchWithDeleted: async () => Promise.reject(dbError("42P01")) }), "エクスポートに失敗しました");
    assert.match(logText(), /Export error/);
    const refuse = async () => Promise.reject(new DomainError("この検索条件は使えません"));
    assert.equal(await exportError({ searchWithDeleted: refuse }), "この検索条件は使えません");
  });
});
