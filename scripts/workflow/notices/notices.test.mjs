// scripts/workflow/notices/notices.test.mjs
// DOWNSTREAM NOTICE(.notices/*.md)の契約テスト。実行: pnpm test scripts/workflow/notices/notices.test.mjs (node:test)
// /sluice が notice を出荷する前に通し、/flux が読む書式(見出し行・checkpoint・fixes・pick・covers・moved・resolves)と食い違わないことを確かめる。
// 本文の欄どうしの検査(uses:・skip_checkpoint:・covers: の参照先・fixes: の前後)は scripts/workflow/notices/noticeFields.mjs(本文の最後の版で読む。索引は持たない、D350)。
// 仕様: .notices/README.md
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cronTaskNames, scanTasks, taskNamesIn } from "../../runner/task/scan.mjs";
import { untakenCheckpoints } from "../../../.claude/skills/flux/incoming.mjs";
import { defaultOnto } from "./reorder.mjs";
import { ledgerPickedIds } from "./hotfixApply.mjs";
import { checkFields, fixesPointsBack, lastNoticeFields, noticeAddCommits } from "./noticeFields.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const NOTICES = ".notices";
const DONE = ".notices/done";

// この id 以降の notice は checkpoint: と manual_steps: も必須(それより前は欄の無い旧 schema が残っている)
export const STRICT_FROM = "20261029-121450";
const REQUIRED = ["from", "date", "severity", "change", "why", "required_actions", "verify", "refs", "notes"];
const REQUIRED_STRICT = ["checkpoint", "manual_steps"];
const SEVERITIES = ["breaking", "action-required", "info"];

/** notice 本文を { id, fields } にする。fields は行頭の `key:` の値(複数行の欄は 1 行目だけ) */
export function parseNotice(text) {
  const lines = text.split("\n");
  const head = lines[0].match(/^# DOWNSTREAM NOTICE id:(\S+)\s*$/);
  const fields = {};
  for (const line of lines.slice(1)) {
    const m = line.match(/^([a-z_]+):\s?(.*)$/);
    if (m && !(m[1] in fields)) fields[m[1]] = m[2].trim();
  }
  return { id: head ? head[1] : null, fields };
}

/** `fixes:` の値を { ids, commits } にする。区切りは `,` */
export function parseFixes(value) {
  const ids = [];
  const commits = [];
  for (const raw of value.split(",")) {
    const token = raw.trim();
    if (!token) continue;
    const c = token.match(/^commit:([0-9a-f]{7,40})$/);
    if (c) commits.push(c[1]);
    else ids.push(token);
  }
  return { ids, commits };
}

/** `moved:` の値を [[old, new], ...] にする。区切りは `;` */
export function parseMoved(value) {
  return value
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((pair) => pair.split(/\s+->\s+/).map((p) => p.trim()));
}

function listNotices(dir) {
  const abs = join(repoRoot, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs)
    .filter((f) => /^\d{8}-\d{6}-.+\.md$/.test(f))
    .map((file) => ({ file, path: `${dir}/${file}`, ...parseNotice(readFileSync(join(abs, file), "utf8")) }));
}

function git(args) {
  return execFileSync("git", args, { cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
}

/**
 * notice を追加した commit(いちばん古い add、done/ へ移したものは元のパスで追加した commit)。未コミットなら null。
 * 表は noticeFields.mjs の noticeAddTable(.notices/ の履歴を 1 回だけ読み HEAD ごとに覚える): notice ごとに git log を
 * 回さない(2 コアで約 2 秒、D505)
 */
function addCommit(id) {
  return noticeAddCommits(repoRoot, id).at(-1) ?? null;
}

function commitExists(sha) {
  try {
    git(["cat-file", "-e", `${sha}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

const active = listNotices(NOTICES);
const done = listNotices(DONE);
// 出荷済みの id = 本文の最後の版が有るもの(作業ツリーか履歴。区間が閉じて消した本文も履歴に残る、D350)
const shipped = lastNoticeFields(repoRoot);
// まだコミットされていない notice(= いま出荷しようとしているもの)。新しい本文(未追跡・追加)だけ:
// 出荷済みの本文の書き直し(D351、説明の直し)は出荷前ではない(moved: の移動元・タスクの名前は足した commit の木の話)
const pending = new Set(
  git(["status", "--porcelain", "--untracked-files=all", "--", NOTICES])
    .split("\n")
    .filter((l) => l.startsWith("??") || l.startsWith("A"))
    .map((l) => l.slice(3).trim())
    .filter((p) => p && !p.startsWith(`${DONE}/`) && !p.startsWith(`${NOTICES}/applied/`)),
);

test("見出しの id とファイル名が一致する", () => {
  const problems = [...active, ...done]
    .filter((n) => `${n.id}.md` !== n.file)
    .map((n) => `${n.path}: 1 行目が \`# DOWNSTREAM NOTICE id:${n.file.replace(/\.md$/, "")}\` ではありません`);
  assert.deepEqual(problems, [], problems.join("\n"));
});

test("現役の notice に必須の欄がある", () => {
  const problems = [];
  for (const n of active) {
    const required = n.id >= STRICT_FROM ? [...REQUIRED, ...REQUIRED_STRICT] : REQUIRED;
    const missing = required.filter((k) => !(k in n.fields));
    if (missing.length) problems.push(`${n.path}: ${missing.join(", ")} がありません`);
    if (n.fields.severity !== undefined && !SEVERITIES.includes(n.fields.severity)) {
      problems.push(`${n.path}: severity は ${SEVERITIES.join(" | ")} のどれか`);
    }
  }
  assert.deepEqual(problems, [], problems.join("\n"));
});

test("checkpoint はラベル(英語ケバブ)か `-` で、ラベルは重ならない", () => {
  const problems = [];
  const seen = new Map();
  for (const n of [...active, ...done]) {
    const cp = n.fields.checkpoint;
    if (cp === undefined || cp === "-") continue;
    if (!/^[a-z0-9][a-z0-9-]*$/.test(cp)) problems.push(`${n.path}: checkpoint "${cp}" が英語ケバブではありません`);
    if (seen.has(cp)) problems.push(`${n.path}: checkpoint "${cp}" が ${seen.get(cp)} と重なっています`);
    else seen.set(cp, n.path);
  }
  assert.deepEqual(problems, [], problems.join("\n"));
});

// 前後は id の文字列ではなく履歴で決める(手で付けた id は追加した順と食い違うことがある)
test("fixes: の参照先が実在し、履歴上で自分より前のもの", () => {
  const problems = [];
  for (const n of active) {
    if (n.fields.fixes === undefined) continue;
    const { ids, commits } = parseFixes(n.fields.fixes);
    if (!ids.length && !commits.length) problems.push(`${n.path}: fixes: が空です`);
    // 前後は足した commit の祖先関係(fixesPointsBack: 未コミットの新しい notice は参照先がコミット済みであることだけを見る。
    // 修正元を親から先に pick した fork では、上流の元の add が修正の add の祖先になる)
    for (const id of ids) {
      if (!shipped.has(id)) {
        problems.push(`${n.path}: fixes: ${id} が .notices/ にも done/ にも履歴にもありません`);
        continue;
      }
      if (id === n.id || !fixesPointsBack(repoRoot, id, n.id)) {
        problems.push(`${n.path}: fixes: ${id} は履歴上で自分より前に出荷された notice ではありません`);
      }
    }
    for (const sha of commits) {
      if (!commitExists(sha)) problems.push(`${n.path}: fixes: commit:${sha} が履歴にありません`);
    }
  }
  assert.deepEqual(problems, [], problems.join("\n"));
});

// pick: = 修正を先に取れるかの印。/sluice が pnpm workflow notices pickCheck で機械で書く(.notices/README.md「修正(fixes)」)
test("pick: は clean か - で、fixes: のある notice にだけ付く(本文の欄)", () => {
  const problems = [];
  const items = [...active, ...done].map((n) => ({ where: n.path, fields: n.fields }));
  for (const n of items) {
    if (n.fields.pick === undefined) continue;
    if (!["clean", "-"].includes(n.fields.pick)) problems.push(`${n.where}: pick: は clean | - のどちらか("${n.fields.pick}")`);
    if (n.fields.fixes === undefined) problems.push(`${n.where}: pick: は fixes: のある notice にだけ書きます`);
  }
  assert.deepEqual(problems, [], problems.join("\n"));
});

test("本文の欄: uses: の実在と区切り・skip_checkpoint: の条件・covers: の参照先(本文の最後の版)", () => {
  const ids = new Set([...pending].map((p) => p.match(/(\d{8}-\d{6}-[^/]+)\.md$/)?.[1]).filter(Boolean));
  const problems = checkFields(repoRoot, { pending: ids, byId: shipped });
  assert.deepEqual(problems, [], problems.join("\n"));
});

test("resolves: は受信箱の指令 id の並び(形・重複)", () => {
  const ORDER_ID = /^\d{8}-\d{6}-[a-z0-9][a-z0-9-]*$/;
  const problems = [];
  for (const n of active) {
    if (n.fields.resolves === undefined) continue;
    const ids = n.fields.resolves.split(",").map((s) => s.trim()).filter(Boolean);
    if (ids.length === 0) problems.push(`${n.path}: resolves: が空です`);
    for (const id of ids) if (!ORDER_ID.test(id)) problems.push(`${n.path}: resolves: ${id} は <YYYYMMDD-HHMMSS>-<slug> の形ではありません`);
    if (new Set(ids).size !== ids.length) problems.push(`${n.path}: resolves: に同じ id が 2 回あります`);
  }
  assert.deepEqual(problems, [], problems.join("\n"));
});

// /flux が cherry-pick する commit の条件(.notices/README.md「緊急修正(hotfix)」)
const HOTFIX_FORBIDDEN = new Set(["pnpm-lock.yaml", "src/app/route-map.jsonl"]);

// 先取りした notice(台帳の picked:)は外す: 先取りは fork の木に無い本体を飛ばす(left-out)ので、取った側の commit は
// notice だけになりうる(.notices/README.md「緊急修正(hotfix)」)。台帳の無い Tier1 では全部を見る
const picked = new Set(ledgerPickedIds(repoRoot));

test("hotfix: の notice は本体と同じ 1 commit で、生成物を含まない", () => {
  const problems = [];
  for (const n of active) {
    if (n.fields.hotfix === undefined || picked.has(n.id)) continue;
    if (!n.fields.hotfix) problems.push(`${n.path}: hotfix: が空です`);
    const own = addCommit(n.id);
    if (!own) continue; // 未コミット(出荷の前)。commit の中身はまだ無い
    const files = git(["diff-tree", "--no-commit-id", "--name-only", "-r", own]).split("\n").filter(Boolean);
    if (!files.some((file) => !file.startsWith(`${NOTICES}/`))) problems.push(`${n.path}: hotfix: の notice の commit に本体がありません`);
    for (const file of files) {
      if (HOTFIX_FORBIDDEN.has(file)) problems.push(`${n.path}: hotfix: の commit に fork ごとに中身が違う ${file} が入っています`);
    }
  }
  assert.deepEqual(problems, [], problems.join("\n"));
});

test("まだ push していない notice の checkpoint_at: を下の /flux が採る(push 済みの notice は見ない)", () => {
  // 未 commit の notice の checkpoint_at: は必ず足す commit より前を指すので採られない
  const bad = active.filter((n) => pending.has(n.path) && n.fields.checkpoint_at && n.fields.checkpoint_at !== "-").map((n) => `${n.path}: checkpoint_at: ${n.fields.checkpoint_at} は、この notice を足す commit より前です`);
  const onto = defaultOnto(repoRoot);
  for (const r of onto ? untakenCheckpoints(repoRoot, onto) : []) {
    bad.push(`${r.id}: checkpoint_at: ${r.checkpoint_at} は採られません(足した commit ${r.add.slice(0, 9)} の後・次の notice の足しより前・先端の線の上、の時だけ)。下の /flux は足した commit で区切ります`);
  }
  const fix = "直し方: checkpoint_at を消し、各 notice をその区間の最後の commit で足す。本文だけを後で直したのなら pnpm workflow notices reorder";
  assert.deepEqual(bad, [], [...bad, fix].join("\n"));
});

test("出荷前の notice の moved: が作業ツリーと合う(移動先がある・移動元が無い)", () => {
  const problems = [];
  for (const n of active) {
    if (!pending.has(n.path) || n.fields.moved === undefined) continue;
    for (const pair of parseMoved(n.fields.moved)) {
      if (pair.length !== 2) {
        problems.push(`${n.path}: moved: "${pair.join(" -> ")}" は \`<old> -> <new>\` の形ではありません`);
        continue;
      }
      const [from, to] = pair;
      if (!existsSync(join(repoRoot, to))) problems.push(`${n.path}: moved: 移動先 ${to} がありません`);
      if (existsSync(join(repoRoot, from))) problems.push(`${n.path}: moved: 移動元 ${from} がまだあります`);
    }
  }
  assert.deepEqual(problems, [], problems.join("\n"));
});

test("出荷前の notice が案内する pnpm task <名前> がこの木に実在する(ドメインのタスク・移行・定期タスク。D32)", () => {
  const known = new Set([...scanTasks(repoRoot).tasks.map((t) => t.name), ...cronTaskNames(repoRoot)]);
  const problems = [];
  for (const n of active) {
    if (!pending.has(n.path)) continue; // 出荷前 = まだ commit していない本文
    const text = readFileSync(join(repoRoot, n.path), "utf8");
    for (const name of taskNamesIn(text)) {
      if (!known.has(name)) problems.push(`${n.path}: pnpm task ${name} がありません(タスクは <ドメイン>:<名前>、src/lib/task/README.md)`);
    }
  }
  assert.deepEqual(problems, [], problems.join("\n"));
});

// ---- 解析関数の単体テスト ----

test("parseFixes: id と commit を分ける", () => {
  assert.deepEqual(parseFixes("20261028-152652-frame-marks-dims, commit:07924f6c"), {
    ids: ["20261028-152652-frame-marks-dims"],
    commits: ["07924f6c"],
  });
});

test("parseMoved: 組を `;` で分ける", () => {
  assert.deepEqual(parseMoved("a/b.ts -> c/b.ts; d -> e"), [
    ["a/b.ts", "c/b.ts"],
    ["d", "e"],
  ]);
});

test("parseNotice: 見出しと欄を読む", () => {
  const { id, fields } = parseNotice("# DOWNSTREAM NOTICE id:20261029-000000-x\nfrom: a\ncheckpoint: x\nrequired_actions:\n1. do\n");
  assert.equal(id, "20261029-000000-x");
  assert.equal(fields.checkpoint, "x");
  assert.equal(fields.required_actions, "");
});
