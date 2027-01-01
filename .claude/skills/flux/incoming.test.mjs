// .claude/skills/flux/incoming.test.mjs — 流入の発見と区間の組み立て(incoming.mjs)を一時の上流と fork で通す。実行: pnpm test .claude/skills/flux/incoming.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { forkIdOf, incoming, isBreak, normalizeUrl, ownerOf, rowFromBody, run, summary, untakenCheckpoints } from "./incoming.mjs";
import { forkIdOfTexts } from "../../../src/lib/forkOwnership/node.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

function notice(id, fields = [], from = "up") {
  return [`# DOWNSTREAM NOTICE id:${id}`, `from: ${from}`, "severity: info", ...fields, "change: c", "required_actions: none", "verify: v", "refs: -", "notes: -", ""].join("\n");
}
const rowOf = (id, fields = []) => {
  const r = rowFromBody(notice(id, fields));
  return [`- id:${r.id}`, ...Object.entries(r.fields).map(([k, v]) => `${k}:${v}`)].join(" | ");
};

/** 小さなリポ: commit(files) / rm(paths) → sha、ship(id) で notice を出す */
function repo(t, name, forkId, from) {
  const dir = mkdtempSync(join(tmpdir(), `incoming-${name}-`));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const g = (...a) => execFileSync("git", ["-C", dir, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  if (from) {
    rmSync(dir, { recursive: true, force: true });
    execFileSync("git", ["clone", "-q", from.dir, dir], { stdio: "ignore" });
    g("remote", "rename", "origin", "upstream");
  } else g("init", "-q", "-b", "main");
  g("config", "user.email", "t@t");
  g("config", "user.name", "t");
  const r = {
    dir,
    g,
    put(files) {
      for (const [f, text] of Object.entries(files)) {
        mkdirSync(dirname(join(dir, f)), { recursive: true });
        writeFileSync(join(dir, f), text);
      }
    },
    commit(files = {}, msg = "c") {
      r.put(files);
      g("add", "-A");
      g("commit", "-qm", msg, "--allow-empty");
      return g("rev-parse", "HEAD");
    },
    /** notice を出す(本文の from: = 自分の名前。一覧は履歴から作るので索引は書かない、D350) */
    ship(id, fields = [], extra = {}) {
      return r.commit({ [`.notices/${id}.md`]: notice(id, fields, forkId), ...extra });
    },
    rm(paths, msg = "rm") {
      g("rm", "-q", "-r", ...paths);
      g("commit", "-qm", msg);
      return g("rev-parse", "HEAD");
    },
    fetch() {
      g("fetch", "-q", "upstream");
    },
  };
  if (!from) r.commit({ "repo.json": `{"repo_id": "${forkId}", "tier": "root"}\n` }, "base");
  else r.commit({ "repo.json": `{"repo_id": "${forkId}", "tier": "middle"}\n`, [`.notices/applied/${forkId}.md`]: "" }, "fork: own name");
  return r;
}

const N = (k) => `20990101-00000${k}-n${k}`;
const ledger = (forkId, ...ids) => ({ [`.notices/applied/${forkId}.md`]: ids.map((id) => `- id:${id} | date:x | commit:- | upstream:x | notes:-\n`).join("") });

/** 2 段: 上流 up(n0 は fork 前)と fork f。n1 区切り / n2 - / n3 区切り / 区切りの後の commit */
function twoTier(t) {
  const up = repo(t, "up", "up");
  up.ship(N(0), ["checkpoint: zero"]);
  const f = repo(t, "f", "f", up);
  const p1 = up.ship(N(1), ["checkpoint: one"]);
  up.ship(N(2), ["checkpoint: -"]);
  const p3 = up.ship(N(3), ["checkpoint: three"]);
  up.commit({ "src/after.txt": "x" });
  f.fetch();
  return { up, f, p1, p3 };
}

test("rows: checkpoint absent = break, skip_checkpoint = not a break", () => {
  assert.equal(isBreak({ id: "a", fields: {} }, new Set()), true);
  assert.equal(isBreak({ id: "a", fields: { checkpoint: "-" } }, new Set()), false);
  assert.equal(isBreak({ id: "a", fields: { checkpoint: "a" } }, new Set(["a"])), false);
  assert.equal(normalizeUrl("git@github.com:Me/Repo.git"), normalizeUrl("https://github.com/me/repo/"));
});

test("segments: inherited and ledgered left out, closed right after a break, '-' rides to the next break, a tail for the rest", (t) => {
  const { f, p1, p3 } = twoTier(t);
  const r = incoming(f.dir, { upstream: "upstream/main" });
  assert.deepEqual(summary(r), [`1:${p1.slice(0, 8)}:${N(1)}`, `2:${p3.slice(0, 8)}:${N(2)},${N(3)}`, `3:${r.tip.slice(0, 8)}:`]);
  assert.match(r.segments[0].notices[0].body, new RegExp(`^${r.tip}:\\.notices/${N(1)}\\.md$`), "the body's last version: the tip's");
  f.commit(ledger("f", N(1)));
  assert.deepEqual(summary(incoming(f.dir, { upstream: "upstream/main" })).map((s) => s.split(":")[2]), [`${N(2)},${N(3)}`, ""]);
});

test("segment 0: a notice already merged but not in the ledger", (t) => {
  const { f, p1 } = twoTier(t);
  f.g("merge", "-q", "--no-edit", p1);
  const r = incoming(f.dir, { upstream: "upstream/main" });
  assert.equal(summary(r)[0], `0:tree:${N(1)}`);
  assert.equal(r.segments[1].n, 1);
});

test("skip_checkpoint on a later fix makes the named notice ride to the next break", (t) => {
  const { up, f, p3 } = twoTier(t);
  up.ship(N(4), ["checkpoint: four", `fixes: ${N(1)}`, `skip_checkpoint: ${N(1)}`, "pick: -"]);
  f.fetch();
  const r = incoming(f.dir, { upstream: "upstream/main" });
  assert.equal(summary(r)[0], `1:${p3.slice(0, 8)}:${N(1)},${N(2)},${N(3)}`);
  assert.equal(r.segments[0].notices[0].skipCheckpoint, true);
});

test("bodies deleted after their segments closed: the same segments (the list is the history), the body read at its last version before the delete", (t) => {
  const { up, f } = twoTier(t);
  const before = summary(incoming(f.dir, { upstream: "upstream/main" })).slice(0, -1);
  up.rm([`.notices/${N(1)}.md`, `.notices/${N(2)}.md`, `.notices/${N(3)}.md`]);
  f.fetch();
  const after = incoming(f.dir, { upstream: "upstream/main" });
  assert.deepEqual(summary(after).slice(0, -1), before);
  const body = after.segments[0].notices[0].body;
  assert.match(f.g("show", body), new RegExp(`id:${N(1)}`));
});

test("the body's last version: a body corrected after its adding commit is read (fields and body) at the tip (D350)", (t) => {
  const { up, f } = twoTier(t);
  up.commit({ [`.notices/${N(1)}.md`]: notice(N(1), ["checkpoint: one", "manual_steps: run the SQL"]).replace("severity: info", "severity: breaking") }, "correct n1");
  f.fetch();
  const r = incoming(f.dir, { upstream: "upstream/main" });
  const n1 = r.segments[0].notices[0];
  assert.equal(n1.fields.severity, "breaking");
  assert.match(f.g("show", n1.body), /severity: breaking/);
  assert.equal(n1.point, r.segments[0].target, "the point stays the adding commit");
});

test("a body added by a merge (a middle tier's relay) is in the list; a renamed body's old name is not", (t) => {
  const up = repo(t, "up", "up");
  up.ship(N(0), ["checkpoint: zero"]);
  const f = repo(t, "f", "f", up);
  up.g("checkout", "-q", "-b", "side");
  up.commit({ "side.txt": "s" }, "side");
  up.g("checkout", "-q", "main");
  up.commit({ "main.txt": "m" }, "main");
  up.g("merge", "-q", "--no-commit", "side");
  up.put({ [`.notices/${N(1)}.md`]: notice(N(1), ["checkpoint: relay"]) });
  up.g("add", "-A");
  up.g("commit", "-qm", "merge side with a relay body");
  const merged = up.g("rev-parse", "HEAD");
  up.ship(N(2), ["checkpoint: old-name"]);
  up.g("mv", `.notices/${N(2)}.md`, `.notices/${N(3)}.md`);
  up.put({ [`.notices/${N(3)}.md`]: notice(N(3), ["checkpoint: old-name"], "up") });
  up.g("add", "-A");
  up.g("commit", "-qm", "rename n2 to n3");
  f.fetch();
  const r = incoming(f.dir, { upstream: "upstream/main" });
  const ids = r.segments.flatMap((s) => s.notices.map((n) => n.id));
  assert.ok(ids.includes(N(1)), ids.join());
  assert.equal(r.segments.find((s) => s.notices.some((n) => n.id === N(1))).target, merged, "the merge is its adding commit");
  assert.ok(ids.includes(N(3)) && !ids.includes(N(2)), ids.join());
});

test("checkpoint_at: taken only after the adding commit, before the next notice's and on the tip's line; else the adding commit and a warning (D353)", (t) => {
  const up = repo(t, "up", "up");
  up.ship(N(0), ["checkpoint: zero"]);
  const f = repo(t, "f", "f", up);
  const p1 = up.ship(N(1), ["checkpoint: one"]);
  const fix = up.commit({ "src/x.txt": "fix" }, "the code n1's body was later written for");
  up.commit({ [`.notices/${N(1)}.md`]: notice(N(1), ["checkpoint: one", `checkpoint_at: ${fix}`]) }, "n1: checkpoint_at");
  const p2 = up.ship(N(2), ["checkpoint: two"]);
  f.fetch();
  let r = incoming(f.dir, { upstream: "upstream/main" });
  assert.equal(r.segments[0].target, fix);
  assert.equal(r.warnings.length, 0, r.warnings.join());
  up.commit({ [`.notices/${N(1)}.md`]: notice(N(1), ["checkpoint: one", `checkpoint_at: ${p2}`]) }, "n1: past the next notice");
  f.fetch();
  r = incoming(f.dir, { upstream: "upstream/main" });
  assert.equal(r.segments[0].target, p1);
  assert.match(r.warnings.join(), new RegExp(`${N(1)}: checkpoint_at: .* を採らない`));
  up.commit({ [`.notices/${N(1)}.md`]: notice(N(1), ["checkpoint: one", "checkpoint_at: 0000000000000000000000000000000000000000"]) }, "n1: unknown");
  f.fetch();
  assert.equal(incoming(f.dir, { upstream: "upstream/main" }).segments[0].target, p1);
});

test("untakenCheckpoints (the ship's check): only notices added in the unpushed range, by the same condition /flux uses; a pushed or an upstream's notice never", (t) => {
  const up = repo(t, "up", "up");
  const before = up.commit({ "src/a.txt": "a" }, "a segment's last code commit");
  up.ship(N(1), ["checkpoint: pushed", `checkpoint_at: ${before}`]);
  const onto = up.g("rev-parse", "HEAD");
  const ids = () => untakenCheckpoints(up.dir, onto).map((r) => r.id);
  assert.deepEqual(ids(), [], "pushed with a bad checkpoint_at: not looked at");
  // the form of 60f533fc9: notices added together, each pointing at a commit before the add
  const code = up.commit({ "src/b.txt": "b" }, "code");
  const add = up.ship(N(2), ["checkpoint: two", `checkpoint_at: ${code}`]);
  assert.deepEqual(untakenCheckpoints(up.dir, onto), [{ id: N(2), checkpoint_at: code, add }]);
  // taken: after the add, before the next notice
  const fix = up.commit({ "src/c.txt": "c" }, "the code n2's body was later written for");
  up.commit({ [`.notices/${N(2)}.md`]: notice(N(2), ["checkpoint: two", `checkpoint_at: ${fix}`]) }, "n2: checkpoint_at");
  assert.deepEqual(ids(), []);
  // past the next notice
  const p3 = up.ship(N(3), ["checkpoint: three"]);
  up.commit({ [`.notices/${N(2)}.md`]: notice(N(2), ["checkpoint: two", `checkpoint_at: ${p3}`]) }, "n2: past n3");
  assert.deepEqual(ids(), [N(2)]);
  // an upstream's notice merged into the range is the upstream's matter
  up.commit({ [`.notices/${N(4)}.md`]: notice(N(4), ["checkpoint: four", `checkpoint_at: ${code}`], "https://example.com/elsewhere.git") }, "elsewhere's n4");
  assert.deepEqual(ids(), [N(2)]);
});

test("3 tiers: a grandparent row's point is the commit the middle tier's ledger recorded it; covered ids ride with the covers side", (t) => {
  const t1 = repo(t, "t1", "t1");
  const t2 = repo(t, "t2", "t2", t1);
  t2.commit(ledger("t2"));
  const t3 = repo(t, "t3", "t3", t2);
  const g1 = t1.ship(N(1), ["checkpoint: g-one"]);
  t1.ship(N(2), ["checkpoint: g-two"]);
  t2.fetch();
  t2.g("merge", "-q", "--no-edit", "upstream/main");
  const rec1 = t2.commit(ledger("t2", N(1), N(2)), "t2 applied g1 g2");
  const r1 = t2.ship(N(5), ["checkpoint: relay", `covers: ${N(2)}`]);
  t3.fetch();
  const r = incoming(t3.dir, { upstream: "upstream/main" });
  assert.equal(r.mid, "t2");
  assert.equal(r.midIsTier, true);
  const s = summary(r);
  assert.equal(s[0], `1:${rec1.slice(0, 8)}:${N(1)}`);
  assert.equal(s[1], `2:${r1.slice(0, 8)}:${N(5)}[${N(2)}]`);
  assert.equal(r.segments[0].notices[0].grandparent, true);
  assert.notEqual(rec1, g1);
  // 中間 Tier の台帳に無い祖父の行 = 足した commit + 警告
  const g3 = t1.ship(N(3), ["checkpoint: g-three"]);
  t2.fetch();
  t2.g("merge", "-q", "--no-edit", "upstream/main");
  t3.fetch();
  const r2 = incoming(t3.dir, { upstream: "upstream/main" });
  assert.ok(r2.segments.some((x) => x.target === g3 && x.notices[0].id === N(3)));
  assert.ok(r2.segments.every((x) => !x.pattern && !x.join), "中間 Tier が上流を merge した形は合流ではない");
  assert.deepEqual(r2.joins, []);
  assert.match(r2.warnings.join(), new RegExp(`${N(3)}: 中間 Tier t2 が未適用`));
});

test("stops: shallow clone (exit 2); an upstream with bodies only is read the same (no index any more)", (t) => {
  const { up, f } = twoTier(t);
  const shallow = mkdtempSync(join(tmpdir(), "incoming-shallow-"));
  t.after(() => rmSync(shallow, { recursive: true, force: true }));
  execFileSync("git", ["clone", "-q", "--depth=1", `file://${f.dir}`, shallow], { stdio: "ignore" });
  const out = [];
  assert.equal(run(shallow, ["--upstream=origin/main"], (l) => out.push(l)), 2);
  assert.match(out.join(), /浅い clone/);
  const bare = repo(t, "bare", "bare");
  bare.commit({ ".notices/20990101-000001-n1.md": notice(N(1)) });
  const g = repo(t, "g", "g", bare);
  bare.commit({ [`.notices/${N(2)}.md`]: notice(N(2), [], "bare") });
  g.fetch();
  const out3 = [];
  assert.equal(run(g.dir, ["--upstream=upstream/main"], (l) => out3.push(l)), 0);
  assert.match(out3.join("\n"), new RegExp(N(2)));
  assert.doesNotMatch(out3.join("\n"), new RegExp(N(1)), "inherited at the fork point");
});

test("self-contained: only node: imports, and a copy written elsewhere runs in the fork's cwd", (t) => {
  const src = readFileSync(join(HERE, "incoming.mjs"), "utf8");
  const imports = [...src.matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]);
  assert.ok(imports.length && imports.every((m) => m.startsWith("node:")), imports.join(", "));
  const { f } = twoTier(t);
  const dir = mkdtempSync(join(tmpdir(), "incoming-copy-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "incoming.mjs"), src);
  const res = spawnSync("node", [join(dir, "incoming.mjs"), "--upstream=upstream/main"], { cwd: f.dir, encoding: "utf8" });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout, new RegExp(`区間 1 → [0-9a-f]{8} one: ${N(1)}`));
});

test("--json through a pipe: the whole output arrives and parses (process.exit used to cut it at the pipe buffer)", (t) => {
  const up = repo(t, "up", "up");
  const f = repo(t, "f", "f", up);
  // 1 commit で notice を多数出して、JSON を数十 KB にする
  const ids = Array.from({ length: 300 }, (_, k) => `20990102-${String(k).padStart(6, "0")}-bulk`);
  const files = { ".notices/shipped/up.md": `# SHIPPED up\n\n${ids.map((id) => rowOf(id, ["checkpoint: bulk"])).join("\n")}\n` };
  for (const id of ids) files[`.notices/${id}.md`] = notice(id, ["checkpoint: bulk"]);
  up.commit(files);
  f.fetch();
  const res = spawnSync("node", [join(HERE, "incoming.mjs"), "--upstream=upstream/main", "--json"], { cwd: f.dir, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  assert.equal(res.status, 0, res.stderr);
  assert.ok(res.stdout.length > 65536, `output too small to exercise the pipe: ${res.stdout.length}`);
  const parsed = JSON.parse(res.stdout);
  assert.equal(parsed.segments.flatMap((s) => s.notices).length, ids.length);
});

test("脇の commit の区間(Backport の道): 本線の notice を名指す修正を脇で出して merge → 合流の事実に名指しが載り、fork が取っていなければ offLine と mainline / 取っていれば・直線なら印なし", (t) => {
  const up = repo(t, "up", "up");
  up.ship(N(0), ["checkpoint: zero"]);
  const f = repo(t, "f", "f", up);
  const p1 = up.ship(N(1), ["checkpoint: one"]);
  up.ship(N(2), ["checkpoint: two"]);
  // 修正 n3 を壊れた地点 p1 の脇の commit で出して --no-ff merge(束 5 の形)
  up.g("switch", "-q", "-c", "fix", p1);
  const side = up.ship(N(3), ["checkpoint: three", `fixes: ${N(2)}`], { "src/fix.txt": "fixed" });
  up.g("switch", "-q", "main");
  // 本線の索引は脇の行も持つ(/sluice は merge で両方の行を残す)
  try {
    up.g("merge", "-q", "--no-ff", "-m", "merge fix", "fix");
  } catch {
    up.g("checkout", "--theirs", "--", ".notices/shipped/up.md");
    up.g("add", "-A");
    up.g("commit", "-qm", "merge fix");
  }
  const merge = up.g("rev-parse", "HEAD");
  up.ship(N(4), ["checkpoint: four"]);
  f.fetch();
  const r0 = incoming(f.dir, { upstream: "upstream/main" });
  const segs = r0.segments;
  const offs = segs.filter((s) => s.offLine);
  assert.equal(offs.length, 1, summary({ segments: segs }).join("\n"));
  assert.ok(r0.joins.some((j) => j.merge === merge && j.naming.some((x) => x.id === N(3) && x.field === "fixes" && x.names.includes(N(2)))), JSON.stringify(r0.joins));
  assert.equal(offs[0].target, side);
  assert.equal(offs[0].mainline, merge);
  const log = [];
  run(f.dir, ["--upstream=upstream/main"], (l) => log.push(l));
  assert.match(log.join("\n"), /脇の commit/);

  // fork が修正を取った(台帳に載る)なら、その区間は無く印も無い
  f.commit(ledger("f", N(3)));
  assert.ok(incoming(f.dir, { upstream: "upstream/main" }).segments.every((s) => !s.offLine));

  // 直線の履歴では印なし
  const { f: f2 } = twoTier(t);
  assert.ok(incoming(f2.dir, { upstream: "upstream/main" }).segments.every((s) => !s.offLine));
});

test("脇で出した修正と本線の両方に区切り: 並べ替えず履歴の順、合流は事実(joins・区間の join)、脇の側の位置は offLine の事実", (t) => {
  const build = () => {
    const up = repo(t, "up", "up");
    up.ship(N(0), ["checkpoint: zero"]);
    const f = repo(t, "f", "f", up);
    const p1 = up.ship(N(1), ["checkpoint: one"]);
    const p2 = up.ship(N(2), ["checkpoint: two"]);
    up.g("switch", "-q", "-c", "fix", p1);
    up.ship(N(3), ["checkpoint: three", `fixes: ${N(1)}`], { "src/fix.txt": "fixed" });
    up.g("switch", "-q", "main");
    up.g("merge", "-q", "--no-ff", "-m", "merge fix", "fix");
    const merge = up.g("rev-parse", "HEAD");
    f.fetch();
    return { f, p2, merge };
  };
  const { f, p2, merge } = build();
  const r = incoming(f.dir, { upstream: "upstream/main" });
  const segs = r.segments.filter((s) => s.target);
  assert.equal(segs.find((s) => s.notices.some((n) => n.id === N(2))).target, p2);
  assert.equal(r.joins.length, 1, JSON.stringify(r.joins));
  assert.equal(r.joins[0].merge, merge);
  assert.deepEqual(r.joins[0].naming, [], "N3 の fixes は分かれの前の N1 を名指す(側の外)");
  assert.equal(segs.find((s) => s.notices.some((n) => n.id === N(3))).join, merge);
  assert.ok(segs.some((s) => s.offLine), summary(r).join("\n"));
});

test("名前の写し forkIdOf は forkIds.mjs の forkIdOfTexts と同じ答え(自己完結のための写し、規則は forkIds.mjs が正本)", () => {
  const CASES = [
    ['{"repo_id": "acme", "tier": "leaf"}', null],
    ['{"repo_id": "acme"}', null],
    ['{"repo_id": "Bad_Name", "tier": "leaf"}', null],
    ['{"repo_id": "-", "tier": "leaf"}', null],
    ['{"tier": "leaf"}', null],
    ["{broken", null],
    ['{"repo_id": "acme"}', "fork_id: other\n"],
    [null, "fork_id: acme\n"],
    [null, "fork_id: acme  # 注釈\n"],
    [null, "fork_id: -\n"],
    [null, "fork_id: Bad\n"],
    [null, "fork_id: a\nfork_id: b\n"],
    [null, "名前の行なし\n"],
    [null, null],
  ];
  for (const [repoJson, projectMd] of CASES) {
    assert.equal(forkIdOf(repoJson, projectMd), forkIdOfTexts({ repoJson, projectMd }).forkId, JSON.stringify({ repoJson, projectMd }));
  }
});

/** 分かれた線の形: 分かれる点の後、本線に main 個・脇の線に side 個の区切り(fields で欄を足す)、--no-ff merge、その後に区切り 1 つ */
function split(t, { main, side, sideFields = () => [], extra = 0 }) {
  const up = repo(t, "up", "up");
  up.ship(N(0), ["checkpoint: zero"]);
  const f = repo(t, "f", "f", up);
  const fork = up.g("rev-parse", "HEAD");
  let k = 1;
  const id = () => `20990101-0001${String(k).padStart(2, "0")}-r${k++}`;
  const mainPts = [];
  for (let i = 0; i < main; i++) { const n = id(); mainPts.push({ id: n, sha: up.ship(n, [`checkpoint: m${i}`]) }); }
  up.g("switch", "-q", "-c", "side", fork);
  const sidePts = [];
  for (let i = 0; i < side; i++) { const n = id(); sidePts.push({ id: n, sha: up.ship(n, [`checkpoint: s${i}`, ...sideFields(mainPts, i)]) }); }
  const lines = [];
  for (let i = 0; i < extra; i++) { up.g("switch", "-q", "-c", `third${i}`, fork); const n = id(); lines.push({ id: n, sha: up.ship(n, [`checkpoint: t${i}`]) }); }
  up.g("switch", "-q", "main");
  // 3 本目以降は続けて merge(重なった合流 = 3 本以上の線)
  const join = (head) => {
    try {
      up.g("merge", "-q", "--no-ff", "-m", `join ${head}`, head);
    } catch {
      up.g("checkout", "--theirs", "--", ".notices/shipped/up.md");
      up.g("add", "-A");
      up.g("commit", "-qm", `join ${head}`);
    }
  };
  join("side");
  const merge = up.g("rev-parse", "HEAD");
  lines.forEach((_, i) => join(`third${i}`));
  const after = id();
  up.ship(after, ["checkpoint: after"]);
  f.fetch();
  return { f, up, mainPts, sidePts, merge, after };
}

const breaksPerSide = (j) => j.sides.map((x) => x.notices.filter((n) => n.break).length);

test("合流: 並べ替えない(区切り点の履歴の順)、joins に merge・側ごとの未適用・名指しなし、その側の区間に pattern join、テキストは 1 行", (t) => {
  const { f, mainPts, sidePts, merge, after } = split(t, { main: 3, side: 1 });
  const r = incoming(f.dir, { upstream: "upstream/main" });
  const segs = r.segments.filter((s) => s.target && !s.tail);
  for (let i = 0; i < segs.length; i++) for (const later of segs.slice(i + 1)) for (const n of later.notices) assert.ok(spawnSync("git", ["-C", f.dir, "merge-base", "--is-ancestor", n.point, segs[i].target]).status !== 0, "履歴の順");
  assert.deepEqual(new Set(segs.slice(0, 4).map((s) => s.target)), new Set([...mainPts, ...sidePts].map((p) => p.sha)), summary(r).join("\n"));
  assert.equal(r.joins.length, 1);
  assert.equal(r.joins[0].merge, merge);
  assert.deepEqual(breaksPerSide(r.joins[0]), [3, 1]);
  assert.deepEqual(r.joins[0].naming, []);
  assert.ok(segs.slice(0, 4).every((s) => s.pattern === "join" && s.join === merge));
  const last = segs.find((s) => s.notices.some((n) => n.id === after));
  assert.equal(last.pattern, undefined);
  assert.ok(r.segments.every((s) => !("rejoin" in s) && !("rejoinMerge" in s)));
  const log = [];
  run(f.dir, ["--upstream=upstream/main"], (l) => log.push(l));
  assert.match(log.join("\n"), new RegExp(`合流 ${merge.slice(0, 8)}: 側ごとの未適用の区切り 3 / 1。区間は履歴の順`));
});

test("合流: 長い線の一部を取った後は残りだけを数える(本線 3 のうち 1 つ取って 2 / 2)", (t) => {
  const { f, mainPts } = split(t, { main: 3, side: 2 });
  f.g("merge", "-q", "--no-ff", "-m", "take m0", mainPts[0].sha);
  f.commit(ledger("f", mainPts[0].id));
  const r = incoming(f.dir, { upstream: "upstream/main" });
  assert.equal(r.joins.length, 1, summary(r).join("\n"));
  assert.deepEqual(breaksPerSide(r.joins[0]), [2, 2]);
});

test("合流: 片側の notice が他の側を名指せば naming に(止めない、並びは履歴の順)", (t) => {
  const { f, mainPts, sidePts } = split(t, { main: 2, side: 1, sideFields: (m) => [`fixes: ${m[0].id}`] });
  const r = incoming(f.dir, { upstream: "upstream/main" });
  assert.deepEqual(r.joins[0].naming, [{ id: sidePts[0].id, field: "fixes", names: [mainPts[0].id] }]);
  const log = [];
  assert.equal(run(f.dir, ["--upstream=upstream/main"], (l) => log.push(l)), 0);
  assert.match(log.join("\n"), new RegExp(`名指し ${sidePts[0].id} fixes: ${mainPts[0].id}`));
});

test("合流: 3 本の線(重なった合流)はそれぞれの merge で出る | 脇の 2 本が台帳済みなら残る線は 1 本で出ない", (t) => {
  const { f, sidePts } = split(t, { main: 2, side: 1, extra: 1 });
  const r = incoming(f.dir, { upstream: "upstream/main" });
  assert.equal(r.joins.length, 2, JSON.stringify(r.joins.map((j) => breaksPerSide(j))));
  const third = f.g("rev-parse", "upstream/third0").trim();
  f.g("merge", "-q", "--no-ff", "-m", "take side", sidePts[0].sha);
  f.g("merge", "-q", "--no-ff", "-m", "take third", third);
  const thirdId = f.g("show", "--name-only", "--format=", third).split("\n").find((x) => x.startsWith(".notices/")).replace(/^\.notices\/|\.md$/g, "");
  f.commit(ledger("f", sidePts[0].id, thirdId));
  assert.deepEqual(incoming(f.dir, { upstream: "upstream/main" }).joins, []);
});

test("合流: 分かれの無い履歴・片側にしか区切りの無い分かれは出ない(印なし)", (t) => {
  const { f } = twoTier(t);
  const r = incoming(f.dir, { upstream: "upstream/main" });
  assert.deepEqual(r.joins, []);
  assert.ok(r.segments.every((s) => !s.pattern && !s.join));
  const { f: f2 } = split(t, { main: 2, side: 0 });
  assert.deepEqual(incoming(f2.dir, { upstream: "upstream/main" }).joins, []);
});

test("owner_by: URL の一致 = url、名前の一致 = name、空の from: や直上の URL が読めない寄せ = none(owner の決め方は今のまま)", (t) => {
  const base = { own: "f", mid: "up", originUrl: "github.com/o/f", upstreamUrl: "github.com/o/up" };
  assert.deepEqual(ownerOf({ ...base, repoUrl: "github.com/o/f", name: "f" }), ["f", "url"]);
  assert.deepEqual(ownerOf({ ...base, repoUrl: "f", name: "f" }), ["f", "name"]);
  assert.deepEqual(ownerOf({ ...base, repoUrl: "github.com/o/up", name: "up" }), ["up", "url"]);
  assert.deepEqual(ownerOf({ ...base, repoUrl: "", name: "" }), ["up", "none"]);
  assert.deepEqual(ownerOf({ ...base, upstreamUrl: "", repoUrl: "github.com/o/x", name: "x" }), ["up", "none"]);
  assert.deepEqual(ownerOf({ ...base, repoUrl: "up", name: "up" }), ["up", "name"]);
  assert.deepEqual(ownerOf({ ...base, repoUrl: "github.com/o/x", name: "x" }), ["grandparent:github.com/o/x", "url"]);
  // 区間の notice に owner_by と生の from(この fixture の from: は名前 "up")
  const { f: f2 } = twoTier(t);
  const n = incoming(f2.dir, { upstream: "upstream/main" }).segments.flatMap((s) => s.notices)[0];
  assert.equal(n.owner_by, "name");
  assert.equal(n.from, "up");
});

test("own: --own names the repo when the work tree's repo.json is upstream's (a railroad track): without it every notice reads as own", (t) => {
  const { f, p1, p3 } = twoTier(t);
  f.put({ "repo.json": `{"repo_id": "up", "tier": "root"}\n` });   // the track's work tree: upstream's repo.json
  const wrong = incoming(f.dir, { upstream: "upstream/main" });
  assert.equal(wrong.own, "up");
  assert.equal(wrong.segments.length, 1, "upstream's notices read as own: only the tail");
  const r = incoming(f.dir, { upstream: "upstream/main", own: "f" });
  assert.equal(r.own, "f");
  assert.deepEqual(summary(r), [`1:${p1.slice(0, 8)}:${N(1)}`, `2:${p3.slice(0, 8)}:${N(2)},${N(3)}`, `3:${r.tip.slice(0, 8)}:`]);
  const lines = [];
  assert.equal(run(f.dir, ["--upstream=upstream/main", "--own=f"], (s) => lines.push(s)), 0);
  assert.match(lines[0], /自分 f /);
  assert.equal(run(f.dir, ["--upstream=upstream/main", "--own=Bad_Name"], (s) => lines.push(s)), 2);
  assert.match(lines.at(-1), /repo_id の形でない/);
});

test("履歴の順: 線が途中で上流の別の線を merge して持ち込んだ区切りも、区間の目標は後ろの区間の notice を含まない", (t) => {
  // up の first-parent = k の線(k1, k2, 合流地点 J の merge, k3)。J = k2 に別の線 q(B0 から)を merge した線(Polaris の 6c1d732ea・
  // 4af4e3618 の形: その merge の両側の merge-base は k2 で、q はどちらの側にも数えない)。脇 S は q から分かれて s0、最後に S を合流
  const up = repo(t, "up", "up");
  up.ship(N(0), ["checkpoint: zero"]);
  const f = repo(t, "f", "f", up);
  const b0 = up.g("rev-parse", "HEAD");
  const k1 = up.ship("20990101-000201-k1", ["checkpoint: k1"]);
  const k2 = up.ship("20990101-000202-k2", ["checkpoint: k2"]);
  up.g("switch", "-q", "-c", "q", b0);
  const q = up.ship("20990101-000203-q", ["checkpoint: q"]);
  up.g("switch", "-q", "-c", "s", q);
  const s0 = up.ship("20990101-000205-s0", ["checkpoint: s0"]);
  up.g("switch", "-q", "-c", "j", k2);
  up.g("merge", "-q", "--no-ff", "-m", "junction takes q", "q");
  up.g("switch", "-q", "main");
  up.g("merge", "-q", "--no-ff", "-m", "k line takes the junction", "j");
  const k3 = up.ship("20990101-000204-k3", ["checkpoint: k3"]);
  up.g("merge", "-q", "--no-ff", "-m", "rejoin s", "s");
  f.fetch();
  const r = incoming(f.dir, { upstream: "upstream/main" });
  const segs = r.segments.filter((x) => x.target);
  const ids = segs.map((x) => x.notices.map((n) => n.id).join("+"));
  assert.ok(ids.indexOf("20990101-000203-q") >= 0, summary(r).join("\n"));
  assert.ok(ids.indexOf("20990101-000203-q") < ids.indexOf("20990101-000204-k3"), `q は k3(q を含む)の前: ${ids.join(" ")}`);
  for (let i = 0; i < segs.length; i++) {
    for (const later of segs.slice(i + 1)) {
      for (const n of later.notices) assert.ok(spawnSync("git", ["-C", f.dir, "merge-base", "--is-ancestor", n.point, segs[i].target]).status !== 0, `区間 ${i} の目標が後ろの ${n.id} を含む: ${ids.join(" ")}`);
    }
  }
  assert.deepEqual([k1, k2, s0].map(Boolean), [true, true, true]);
});
