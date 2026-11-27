// scripts/structure/domain/tests/cache.test.mjs
// 共有の読みの宣言 cache の検査(checks/cache.mjs・checks/cacheDeclarations.mjs)と広げ方・寿命の上限の読み(spec/cache.mjs)の契約テスト(D126・D155・D156)。
// 実行: pnpm test scripts/structure/domain/tests/cache.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { domainCacheIssues, registrationCacheIssues } from "../checks/cache.mjs";
import { cacheDeclarationIssues } from "../checks/cacheDeclarations.mjs";
import { readCacheWorld } from "../domain/workspace.mjs";
import { CACHE_MAX_LIFE_SECONDS_DEFAULT, expandReadsFrom, parseCacheLifeCap, ruleOfDomainRead, ruleOfRegistration } from "../spec/cache.mjs";
import { writeDeclaration } from "./helpers.mjs";

const config = { singular: "post", dbEngine: "Neon", fields: [{ name: "title" }] };
// 世界: post(post・postComment)・user(user)・tag(tag)・note(表の登録の無いドメイン)
const registrationsByDomain = new Map([
  ["post", ["post", "postComment"]],
  ["user", ["user"]],
  ["tag", ["tag"]],
  ["note", []],
]);
const registrationNames = new Set(["post", "postComment", "user", "tag"]);
const world = { maxLifeSeconds: CACHE_MAX_LIFE_SECONDS_DEFAULT, registrationsByDomain, registrationNames };
const checkRegistration = (cache, extra = {}) => registrationCacheIssues(cache, { registration: "postComment", config, ...world, ...extra });
const checkDomain = (cache, extra = {}) => domainCacheIssues(cache, { domain: "post", ...world, ...extra });

test("登録の cache: kind・life・readsFrom だけ、正しい形は問題 0", () => {
  assert.deepEqual(checkRegistration({ kind: "tagged", life: "hours", readsFrom: ["user"] }), []);
  assert.deepEqual(checkRegistration({ kind: "ttl", life: { revalidate: 60, expire: 600 } }), []);
  const issues = checkRegistration({ kind: "eager", life: "hours", extra: 1 }).join("\n");
  assert.match(issues, /cache\.kind は tagged \/ ttl/);
  assert.match(issues, /知らない鍵 extra/);
  assert.match(checkRegistration({ kind: "tagged", life: "hours" }, { config: { ...config, dbEngine: "Firestore" } }).join("\n"), /Neon の登録だけ/);
});

test("前の形の鍵(mode・readsDomains・get・list・reads)は直し方を言って止める", () => {
  const issues = checkRegistration({ mode: "tagged", life: "hours", readsDomains: ["user"], get: false, list: { limit: 10 }, reads: [] }).join("\n");
  assert.match(issues, /鍵 mode は使えない: kind に名前が替わった/);
  assert.match(issues, /鍵 readsDomains は使えない: readsFrom に名前が替わった/);
  assert.match(issues, /鍵 get は使えない/);
  assert.match(issues, /鍵 list は使えない/);
  assert.match(issues, /鍵 reads は使えない: 手書きの読みは domain\.json の cache\.reads/);
});

test("寿命: 必ず有限、上限は config の 1 つの値(既定 1 日)を tagged・ttl の両方に当てる", () => {
  assert.match(checkRegistration({ kind: "tagged", life: "default" }).join("\n"), /"default" は書けません/);
  assert.match(checkRegistration({ kind: "tagged", life: "seconds" }).join("\n"), /"seconds" は書けません/);
  assert.match(checkRegistration({ kind: "tagged" }).join("\n"), /cache\.life を書いてください/);
  // "hours" = 1 日 = 既定の上限ちょうど、"days" = 7 日は超える(tagged も ttl も)
  assert.deepEqual(checkRegistration({ kind: "ttl", life: "hours" }), []);
  assert.match(checkRegistration({ kind: "tagged", life: "days" }).join("\n"), /寿命 604800 秒は上限 86400 秒を超えます/);
  assert.match(checkRegistration({ kind: "ttl", life: "days" }).join("\n"), /上限 86400 秒を超えます/);
  // fork が上限を上げれば通る
  assert.deepEqual(checkRegistration({ kind: "tagged", life: "days" }, { maxLifeSeconds: 7 * 24 * 60 * 60 }), []);
  assert.match(checkRegistration({ kind: "tagged", life: { revalidate: 600, stale: 900, expire: 60 } }).join("\n"), /stale ≤ revalidate ≤ expire/);
});

test("寿命の上限の読み: 設定の値のファイルの maxLifeSeconds(無ければ既定 1 日)、リテラルでない・正の整数でない値は問題", () => {
  assert.deepEqual(parseCacheLifeCap(null), { maxLifeSeconds: 86400 });
  assert.deepEqual(parseCacheLifeCap('import type { CacheTagsOverride } from "@/lib/cacheTags";\n\nexport default {} satisfies CacheTagsOverride;\n'), { maxLifeSeconds: 86400 });
  assert.deepEqual(parseCacheLifeCap("export default { maxLifeSeconds: 3600 } satisfies CacheTagsOverride;\n"), { maxLifeSeconds: 3600 });
  assert.match(parseCacheLifeCap("export default { maxLifeSeconds: HOURS } satisfies X;\n").problem, /maxLifeSeconds/);
  assert.match(parseCacheLifeCap("export default { maxLifeSeconds: 0 };\n").problem, /正の整数/);
});

test("readsFrom: ドメイン名は全部の登録に広げ、登録名はその登録、知らない名前・表の無いドメイン・重なり・自分の登録は止める", () => {
  assert.deepEqual(expandReadsFrom(["post", "user"], registrationsByDomain, registrationNames), { registrations: ["post", "postComment", "user"], unknown: [] });
  assert.deepEqual(expandReadsFrom(["postComment", "ghost"], registrationsByDomain, registrationNames), { registrations: ["postComment"], unknown: ["ghost"] });
  const issues = checkRegistration({ kind: "tagged", life: "hours", readsFrom: ["ghost", "note", "user", "user", "postComment"] }).join("\n");
  assert.match(issues, /readsFrom の ghost はドメインにも登録にもありません/);
  assert.match(issues, /readsFrom の note は表の登録の無いドメイン/);
  assert.match(issues, /readsFrom の user が重なっています/);
  assert.match(issues, /readsFrom に自分\(postComment\)は書けません/);
  // 自分と同じ名前のドメインは書ける(兄弟の登録へ広がる、自分は先頭に 1 つ)
  assert.deepEqual(ruleOfRegistration("post", { kind: "tagged", life: "hours", readsFrom: ["post", "user"] }, registrationsByDomain, registrationNames), {
    kind: "tagged",
    life: "hours",
    tags: ["post", "postComment", "user"],
  });
  assert.deepEqual(ruleOfRegistration("tag", { kind: "ttl", life: "minutes", readsFrom: ["user"] }, registrationsByDomain, registrationNames).tags, [], "ttl はキャッシュタグを持たない");
});

test("128: 広げた後の 1 つの読みのキャッシュタグが上限を超えると止める(get は自分の分が 2 つ)", () => {
  const many = Array.from({ length: 127 }, (_, i) => `r${i}`);
  const big = { ...world, registrationsByDomain: new Map([...registrationsByDomain, ["big", many]]), registrationNames: new Set([...registrationNames, ...many]) };
  // 自分 + 127 = 128 の登録 → キャッシュタグ 129
  assert.match(registrationCacheIssues({ kind: "tagged", life: "hours", readsFrom: ["big"] }, { registration: "tag", config, ...big }).join("\n"), /キャッシュタグが 129 個で上限 128 を超えます/);
  assert.deepEqual(registrationCacheIssues({ kind: "tagged", life: "hours", readsFrom: many.slice(0, 126) }, { registration: "tag", config, ...big }), []);
});

test("domain.json の cache.reads: 読みごとに kind・life(ドメインの既定は無い)、名前の形、既定 = 自分のドメインの全部の登録", () => {
  assert.deepEqual(checkDomain({ reads: { ranking: { kind: "tagged", life: "hours", readsFrom: ["user"] }, recent: { kind: "ttl", life: "minutes" } } }), []);
  const issues = checkDomain({ kind: "tagged", reads: { Bad: { kind: "tagged", life: "hours" }, noKind: { life: "hours" }, old: { name: "x", limit: 3, kind: "tagged", life: "hours" } } }).join("\n");
  assert.match(issues, /cache: 知らない鍵 kind/, "ドメイン全体の既定は書けない");
  assert.match(issues, /cache\.reads\.Bad: 名前は小文字で始まる英数字/);
  assert.match(issues, /cache\.reads\.noKind\.kind は tagged \/ ttl にしてください\(ドメインの既定は無い/);
  assert.match(issues, /cache\.reads\.old: 知らない鍵 name/);
  assert.match(checkDomain({ reads: [{ name: "published", limit: 3 }] }).join("\n"), /配列の名前付きの読みは無くなった/);
  assert.deepEqual(ruleOfDomainRead("post", { kind: "tagged", life: "hours", readsFrom: ["tag"] }, registrationsByDomain, registrationNames).tags, ["post", "postComment", "tag"]);
  // 表の登録の無いドメインの tagged の読みは、readsFrom が無ければ広げた後 0 で止める
  assert.match(domainCacheIssues({ reads: { feed: { kind: "tagged", life: "hours" } } }, { domain: "note", ...world }).join("\n"), /広げた後のキャッシュタグが 0/);
  assert.deepEqual(domainCacheIssues({ reads: { feed: { kind: "tagged", life: "hours", readsFrom: ["post"] } } }, { domain: "note", ...world }), []);
  assert.deepEqual(domainCacheIssues({ reads: { feed: { kind: "ttl", life: "minutes" } } }, { domain: "note", ...world }), []);
});

test("全部の宣言の検査: 主・主でない登録の entity.json、fork の上書き、domain.json の cache.reads、廃止した cache.json、設定の上限", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cache-decl-"));
  try {
    const write = (rel, value) => {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.writeFileSync(path.join(root, rel), typeof value === "string" ? value : JSON.stringify(value));
    };
    writeDeclaration(root, "post", { ...config, generate: false, cache: { kind: "tagged", life: "hours", readsFrom: ["user"] } });
    write("src/domains/post/domain.json", { domainConfigVersion: "2.0", cache: { reads: { ranking: { kind: "tagged", life: "hours" } } } });
    write("src/domains/post/entities/postComment/entity.json", { ...config, singular: "post_comment", cache: { kind: "ttl", life: "minutes" } });
    write("src/domains/post/entities/postDraft/entity.json", { ...config, singular: "post_draft" });
    writeDeclaration(root, "user", { ...config, singular: "user" });
    writeDeclaration(root, "tag", { ...config, singular: "tag", cache: { kind: "tagged", life: "hours" } });
    write("src/domains/tag/entities/tag/entity.override.ts", 'export const entityOverride = { cache: { kind: "tagged", life: "default" } };\n');
    writeDeclaration(root, "plain", config);
    write("src/domains/plain/cache.json", { kind: "tagged", life: "hours" });
    const rows = ["post", "user", "tag", "plain"].map((name) => ({ kind: "domains", name, dir: `src/domains/${name}`, domainJson: true }));
    const read = readCacheWorld(root, rows);
    assert.deepEqual(read.registrationsByDomain.get("post"), ["post", "postComment", "postDraft"]);
    assert.deepEqual(read.lifeCap, { maxLifeSeconds: 86400 });
    const { issues, declared } = cacheDeclarationIssues(read);
    assert.deepEqual(declared.sort(), ["post", "post.ranking", "postComment", "tag"]);
    const text = issues.join("\n");
    assert.match(text, /\[tag\] cache\.life に "default" は書けません/, "上書きの cache で見る");
    assert.match(text, /\[plain\] src\/domains\/plain\/cache\.json は廃止\(D353\)/);
    assert.equal(issues.length, 2, text);
    // 設定の上限を下げると、上限を超えた宣言を名指す
    write("src/config/lib/cacheTags.config.ts", "export default { maxLifeSeconds: 3600 } satisfies CacheTagsOverride;\n");
    assert.match(cacheDeclarationIssues(readCacheWorld(root, rows)).issues.join("\n"), /\[post\] cache\.life の寿命 86400 秒は上限 3600 秒を超えます/);
    write("src/config/lib/cacheTags.config.ts", "export default { maxLifeSeconds: 1.5 };\n");
    assert.match(cacheDeclarationIssues(readCacheWorld(root, rows)).issues.join("\n"), /maxLifeSeconds は正の整数/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
