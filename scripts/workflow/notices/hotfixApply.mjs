// scripts/workflow/notices/hotfixApply.mjs
// 緊急修正(hotfix:)の先取りを fork で行う(/flux の HOTFIX、.notices/README.md「緊急修正(hotfix)」)。
// どの fork でも止まらずに当たること(当たらない部分は飛ばして記録し、後の区間で届く)。止まるのは 3 方向のぶつかりだけ
// (fork の変更を黙って上書きも削除もしない)。/flux・鉄道・艦隊はいつも上流の先端の版のこの道具で当てる(fork の木の版は使わない)。
// 元の commit が変えたファイルごとに決める(cherry-pick には頼らない)。人には聞かない:
//   - 道具が上流の先端を読むファイル(TIP_READ: .claude/skills/flux/ の下)→ 外す(left-out)。/flux も鉄道もその手順と
//     incoming.mjs を上流の先端の版で読むので、fork に先に入れる物ではない
//   - どのファイルもいつも 3 方向で当てる(D135): 基 = 元の commit の親の版、こちら = fork の HEAD、あちら = 元の commit の版
//     - fork の版が元の commit の版と同じ → 何もしない
//     - 変える直し: git merge-file で合わせ、通れば採る(merged)、ぶつかれば全部取り消して止まる
//       ただし fork の版が merge-base の版と同じ(手で変えていない、取り込みが遅れているだけ)ぶつかりは止めず、後の区間に任せる
//       (lagging)。足す直しでも足さない: fork が触っていないファイルに足すと、次の区間の merge で必ずぶつかる
//     - 消す直し: fork の版が基と同じ時だけ消す(deleted)。違えば止まる(fork の変更を黙って消さない)
//     - 足す直し: fork に無ければ足す(added)。同じ道に別の中身があれば止まる
//     fork の版を「上流のどれかの版と同じ」で見分けて元の commit の版に丸ごと置き換える道は持たない: 直しの線が fork の
//     取り込んだ上流の後の変更を持たない時、置き換えはその変更を消した(pandora の F16)
//   - 生成物(fork の木の受け口の一覧の generated / region の行、ドメインの毎回の出力)は 3 方向で当てず書かない: 生成器の命令を
//     出す(regenerate)。エージェントが先取りの後に回し、fork の元(直しを当てた後)から作り直す。次の区間でも作り直しで解ける
//   - 1 行 1 項目の一覧(受け口の一覧の append の行で JSON でない物、CATALOG.md)は 3 方向がぶつかったら直しが足した行だけを入れる(appended)。
//     入れる所 = 直しの親でその塊の直前の行(無ければ直後の行)が fork の版に 1 回だけある所。決まらなければ gap append(止めない)。
//     次の区間の merge のぶつかりは /flux の取り込みの表の append の行(上流の中身が先、fork の追加が後)で解ける
//   - 直す相手が fork の木に無い → 飛ばす(left-out)。後の区間で届く。上流で merge-base から元の commit の親までに名前が
//     変わった行(git diff -M の R の行で、そのパスを前か今に持つ物の全部)を候補として出す(rename-candidate)。道具は選ばず
//     書かない: 前の場所に手で当てるか区間で届くのを待つかは /flux のエージェントが決める(D476)
// 当てた後に fork の木で 5 つの確かめ(lib.hotfixGaps.mjs: 足した・変えたルールの paths: の当たり・notice の手順の pnpm の命令・
// 名指したパス・当てた・足したコードの相対 import 先と、そこから名前で取る物の export・当てた・足した物が前提にする lib
// (`@/lib/<名>` の import と lib の package.json の libs))を回し、足りない物を gap の行で出す(止めない)。
// 通れば 1 commit(元の題 + `(cherry picked from commit <sha>)`)。台帳の行と区間の検査は /flux の手順のまま(この道具は書かない)。
//
// 実行: node <上流の先端から出した>/scripts/workflow/notices/hotfixApply.mjs <元の commit> [--upstream=<ref>](fork の checkout で)
//   --upstream = 直接の親の ref(既定 upstream/main。merge-base を取る)。作業ツリーは綺麗であること
// 出力(1 行ずつ、タブ区切り): picked <新しい sha> / merged <path> / deleted <path> / added <path> /
//   left-out <path> / lagging <path>(遅れだけのぶつかり、後の区間で届く)/ regenerate <path> <命令>(生成物: 先取りの後に回す)/
//   appended <path>(一覧に足した行だけ入れた)/ rename-candidate <path> <R の行> / gap <rules|scripts|paths|imports|libs|append> <物> / notes <台帳の notes に写す文>
//   (台帳の notes の語 moved-merged は D476 から出ない。読み手の数えは 0 のまま)
//   止まった時: conflict <path>(3 方向でぶつかった・fork が変えたファイルを消す直し・fork に別の中身がある足す直し)
//   exit 0 = 取れた | 1 = ぶつかった(何も残さない) | 2 = 使い方・作業ツリー・commit の誤り
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { explainPath, explainView, matchIntake, parseIntake } from "../../../src/lib/forkOwnership/node.mjs";
import { findGaps, importGaps, libGaps } from "./lib.hotfixGaps.mjs";

/** 道具が上流の先端の版を読むファイルの置き場(緊急修正の先取りの対象にしない) */
export const TIP_READ = [".claude/skills/flux/"];

function git(cwd, args, input) {
  return execFileSync("git", ["-C", cwd, "-c", "core.quotePath=false", ...args], { encoding: "utf8", input, stdio: ["pipe", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
}
function tryGit(cwd, args) {
  const r = spawnSync("git", ["-C", cwd, "-c", "core.quotePath=false", ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return { ok: r.status === 0, out: r.stdout ?? "", err: r.stderr ?? "" };
}
const lines = (text) => text.split("\n").filter(Boolean);
const isTipRead = (path) => TIP_READ.some((dir) => path.startsWith(dir));
/** <rev>:<path> の blob の id(無ければ null) */
const blobAt = (repo, rev, path) => {
  const r = tryGit(repo, ["rev-parse", "-q", "--verify", `${rev}:${path}`]);
  return r.ok ? r.out.trim() : null;
};
const showAt = (repo, rev, path) => git(repo, ["show", `${rev}:${path}`]);

/** 台帳(.notices/applied/*.md の HEAD の版)で picked: の付いた行の notice id(先取りした緊急修正・先に取った修正) */
export function ledgerPickedIds(repo) {
  const out = [];
  for (const f of lines(tryGit(repo, ["ls-tree", "--name-only", "HEAD", ".notices/applied/"]).out)) {
    const text = tryGit(repo, ["show", `HEAD:${f}`]).out;
    for (const m of text.matchAll(/^- id:(\S+?)\s*\|.*\|\s*picked:[0-9a-f]{7,40}\b/gm)) {
      if (!out.includes(m[1])) out.push(m[1]);
    }
  }
  return out;
}

/** 3 方向: ours に base → theirs の差分を当てる。{ ok, text } */
export function mergeText(ours, base, theirs) {
  const dir = mkdtempSync(join(tmpdir(), "hotfix-apply-"));
  try {
    const [o, b, t] = ["ours", "base", "theirs"].map((n) => join(dir, n));
    writeFileSync(o, ours);
    writeFileSync(b, base);
    writeFileSync(t, theirs);
    const r = spawnSync("git", ["merge-file", "-p", o, b, t], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    return r.status === 0 ? { ok: true, text: r.stdout } : { ok: false };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * fork の木(HEAD)の受け口の一覧から、パスの種類と生成器の命令を引く(上流の先端の読み手で fork の木のデータを読む)。
 * 一覧が読めなければ何も分けない(今までどおり 3 方向)
 */
export function intakeKinds(repo) {
  const text = tryGit(repo, ["show", "HEAD:src/lib/forkOwnership/intake.txt"]);
  const intake = text.ok ? parseIntake(text.out) : { rules: [], errors: ["no intake"] };
  if (intake.errors.length > 0) return { kind: () => null, generatedCommand: () => null };
  let view = null;
  const viewOf = () =>
    (view ??= explainView({ files: lines(git(repo, ["ls-tree", "-r", "--name-only", "HEAD"])), read: (f) => (blobAt(repo, "HEAD", f) ? showAt(repo, "HEAD", f) : null), intake: intake.rules }));
  return {
    kind: (path) => matchIntake(intake.rules, path)?.kind ?? null,
    generatedCommand: (path) => {
      const answer = explainPath(path, viewOf(), { tier: "tier1", addable: false, parent: "-" });
      return answer.type === "generated" ? (answer.generated?.command ?? answer.source ?? null) : null;
    },
  };
}

/**
 * 直し(base → theirs)が足した行の塊だけを ours に入れる(足すだけの直しに限る)。{ ok, text } か { ok: false, missing: 入れられない行 }
 * 入れる所 = base でその塊の直前の行(無ければ直後の行)が ours に 1 回だけある所。消す・変える行があれば入れない
 */
export function insertAddedLines(ours, base, theirs) {
  const split = (t) => t.split("\n");
  const b = split(base);
  const t = split(theirs);
  // 行の差(LCS)で足した塊を出す。base の行が theirs で消えていれば足すだけの直しではない
  const n = b.length;
  const m = t.length;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = b[i] === t[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  if (dp[0][0] !== n) return { ok: false, missing: t.filter((line) => !b.includes(line)) };
  /** @type {{ after: number, lines: string[] }[]} after = base の何行目の後(-1 = 先頭) */
  const blocks = [];
  let i = 0;
  for (let j = 0; j < m; j++) {
    if (i < n && b[i] === t[j]) i++;
    else {
      const last = blocks.at(-1);
      if (last && last.after === i - 1) last.lines.push(t[j]);
      else blocks.push({ after: i - 1, lines: [t[j]] });
    }
  }
  const o = split(ours);
  const once = (line) => o.filter((x) => x === line).length === 1;
  const inserts = [];
  const missing = [];
  for (const block of blocks) {
    const before = block.after >= 0 ? b[block.after] : null;
    const next = block.after + 1 < n ? b[block.after + 1] : null;
    if (before !== null && before !== "" && once(before)) inserts.push({ at: o.indexOf(before) + 1, lines: block.lines });
    else if (next !== null && next !== "" && once(next)) inserts.push({ at: o.indexOf(next), lines: block.lines });
    else missing.push(...block.lines);
  }
  if (missing.length > 0) return { ok: false, missing };
  for (const ins of inserts.sort((x, y) => y.at - x.at)) o.splice(ins.at, 0, ...ins.lines);
  return { ok: true, text: o.join("\n") };
}

/** 上流で base から to までに名前が変わった行のうち、paths のどれかを前か今に持つ物: [{ path, line, from, to, score }](選ばない) */
export function renameCandidates(repo, base, to, paths) {
  if (!paths.length) return [];
  const rows = lines(tryGit(repo, ["diff", "-M", "--name-status", "--diff-filter=R", base, to]).out).map((line) => {
    const [st, from, dest] = line.split("\t");
    return { line, from, to: dest, score: st };
  });
  return paths.flatMap((path) => rows.filter((r) => r.from === path || r.to === path).map((r) => ({ path, ...r })));
}

/**
 * 決める(作業ツリーには書かない)。actions = [{ kind, path, text? }]
 * kind: add(元の commit の版を足す)/ delete / write(text = 3 方向の結果)
 */
export function plan(repo, orig, base) {
  const parent = `${orig}^`;
  const r = { merged: [], deleted: [], added: [], leftOut: [], lagging: [], regenerate: [], appended: [], appendGaps: [], renameCandidates: [], conflicts: [], actions: [] };
  const kindOf = intakeKinds(repo);
  for (const l of lines(git(repo, ["diff-tree", "--no-commit-id", "-r", "--no-renames", "--name-status", orig]))) {
    const [st, path] = l.split("\t");
    const status = st[0];
    if (isTipRead(path)) {
      r.leftOut.push(path);
      continue;
    }
    const head = blobAt(repo, "HEAD", path);
    const want = status === "D" ? null : blobAt(repo, orig, path);
    if (head === want) continue; // 既に同じ(消す直しで fork にも無い時を含む)
    if (!head) {
      if (status === "A") {
        r.actions.push({ kind: "add", path });
        r.added.push(path);
      } else r.leftOut.push(path); // 直す相手が無い: 飛ばす(名前の変わった候補は下で並べるだけ)
      continue;
    }
    if (status === "D") {
      // 消すのは fork の版が基(元の commit の親)と同じ時だけ
      if (head === blobAt(repo, parent, path)) {
        r.actions.push({ kind: "delete", path });
        r.deleted.push(path);
      } else r.conflicts.push(path);
      continue;
    }
    // 生成物: 書かずに作り直す命令を出す
    const command = kindOf.generatedCommand(path);
    if (command) {
      r.regenerate.push({ path, command });
      continue;
    }
    // 3 方向(基の無い足しは 3 方向にならないので止まる)
    const m = status !== "A" && blobAt(repo, parent, path) ? mergeText(showAt(repo, "HEAD", path), showAt(repo, parent, path), showAt(repo, orig, path)) : { ok: false };
    if (m.ok) {
      r.actions.push({ kind: "write", path, text: m.text });
      r.merged.push(path);
    } else if (head === blobAt(repo, base, path)) r.lagging.push(path); // 遅れだけ: 止めず、後の区間で届く(足さない)
    else if (kindOf.kind(path) === "append" && !path.endsWith(".json") && status !== "A" && blobAt(repo, parent, path)) {
      const ins = insertAddedLines(showAt(repo, "HEAD", path), showAt(repo, parent, path), showAt(repo, orig, path));
      if (ins.ok) {
        r.actions.push({ kind: "write", path, text: ins.text });
        r.appended.push(path);
      } else r.appendGaps.push(...ins.missing.map((line) => `${path}: ${line}`));
    } else r.conflicts.push(path);
  }
  r.renameCandidates = renameCandidates(repo, base, parent, r.leftOut.filter((x) => !isTipRead(x)));
  return r;
}

/** 当てた後の fork の木(作業ツリー + index)で 5 つの確かめ。[{ kind, item }]。applied = 当てた・足したファイル(無ければ元の commit が変えた物で木にある物) */
export function treeGaps(repo, orig, applied) {
  const files = lines(git(repo, ["ls-files"]));
  const changed = lines(git(repo, ["diff-tree", "--no-commit-id", "-r", "--name-only", "--diff-filter=AMR", orig]));
  const read = (f) => (existsSync(join(repo, f)) ? readFileSync(join(repo, f), "utf8") : null);
  const rules = changed.filter((f) => /^\.claude\/rules\/.+\.md$/.test(f) && files.includes(f)).map((file) => ({ file, text: read(file) }));
  const nf = changed.find((f) => /^\.notices\/[^/]+\.md$/.test(f));
  const notice = nf ? (read(nf) ?? showAt(repo, orig, nf)) : "";
  const pjText = read("package.json");
  const g = findGaps({ files, packageJson: pjText ? JSON.parse(pjText) : null, rules, notice });
  const imports = importGaps({ files, changed: applied ?? changed.filter((f) => files.includes(f)), read }).map((x) =>
    x.all ? { kind: "imports", item: `${x.file}: 先取りしても動かない(import 先が fork に無い: ${x.targets.join(", ")})` } : { kind: "imports", item: `${x.file} -> ${x.target}` },
  );
  const libs = libGaps({ files, changed: applied ?? changed.filter((f) => files.includes(f)), read }).map((x) => ({
    kind: "libs",
    item: x.via === "libs" ? `${x.file}: libs の ${x.lib} が fork に無い` : `${x.file} -> @/lib/${x.lib}(lib が fork に無い)`,
  }));
  return [...g.rules.map((x) => ({ kind: "rules", item: `${x.file}: ${x.globs.join(", ")}` })), ...g.scripts.map((s) => ({ kind: "scripts", item: s })), ...g.paths.map((p) => ({ kind: "paths", item: p })), ...imports, ...libs];
}

/**
 * @param {string} repo  fork の作業ツリー
 * @param {string} sha   元の commit
 * @param {string} upstream 直接の親の ref
 */
export function hotfixApply(repo, sha, upstream = "upstream/main") {
  const empty = { status: "error", merged: [], deleted: [], added: [], leftOut: [], lagging: [], regenerate: [], appended: [], appendGaps: [], renameCandidates: [], conflicts: [], gaps: [] };
  const full = tryGit(repo, ["rev-parse", "--verify", `${sha}^{commit}`]);
  if (!full.ok) return { ...empty, message: `commit がありません: ${sha}` };
  const orig = full.out.trim();
  if (lines(git(repo, ["status", "--porcelain", "--untracked-files=no"])).length > 0) return { ...empty, message: "作業ツリーに未コミットの変更があります" };
  const mb = tryGit(repo, ["merge-base", "HEAD", upstream]);
  if (!mb.ok) return { ...empty, message: `merge-base を取れません(${upstream})` };
  const p = plan(repo, orig, mb.out.trim());
  const result = { ...empty, ...p };
  delete result.actions;
  if (p.conflicts.length > 0) return { ...result, status: "conflict" };
  for (const a of p.actions) {
    if (a.kind === "add") git(repo, ["checkout", orig, "--", a.path]);
    else if (a.kind === "delete") git(repo, ["rm", "-q", "--", a.path]);
    else {
      writeFileSync(join(repo, a.path), a.text);
      git(repo, ["add", "--", a.path]);
    }
  }
  result.gaps = [...treeGaps(repo, orig, [...p.merged, ...p.added, ...p.appended]), ...p.appendGaps.map((item) => ({ kind: "append", item }))];
  const subject = git(repo, ["log", "-1", "--format=%B", orig]).trimEnd();
  const c = tryGit(repo, ["commit", "-q", "--allow-empty", "--no-verify", "-m", `${subject}\n\n(cherry picked from commit ${orig})`]);
  if (!c.ok) {
    tryGit(repo, ["reset", "-q", "--merge"]);
    return { ...result, status: "error", message: `commit できません: ${c.err.trim()}` };
  }
  return { ...result, status: "picked", picked: git(repo, ["rev-parse", "HEAD"]).trim() };
}

/** 台帳の notes に写す文 */
export function ledgerNotes(r) {
  const parts = ["hotfix pick"];
  if (r.merged.length) parts.push(`merged: ${r.merged.join(",")}`);
  if (r.deleted.length) parts.push(`deleted: ${r.deleted.join(",")}`);
  if (r.added.length) parts.push(`added: ${r.added.join(",")}`);
  if (r.leftOut.length) parts.push(`left-out: ${r.leftOut.join(",")}`);
  if (r.lagging.length) parts.push(`lagging: ${r.lagging.join(",")}`);
  if (r.regenerate.length) parts.push(`regenerate: ${r.regenerate.map((x) => x.path).join(",")}`);
  if (r.appended.length) parts.push(`appended: ${r.appended.join(",")}`);
  if (r.gaps.length) parts.push(`gap: ${r.gaps.map((g) => g.item).join(",")}`);
  if (r.renameCandidates.length) parts.push(`rename-candidate: ${r.renameCandidates.map((c) => `${c.from}->${c.to}(${c.score})`).join(",")}`);
  return parts.join("; ");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const sha = args.find((a) => !a.startsWith("--"));
  const upstream = (args.find((a) => a.startsWith("--upstream=")) ?? "--upstream=upstream/main").slice("--upstream=".length);
  if (!sha) {
    console.error("使い方: node <上流の先端から出した>/scripts/workflow/notices/hotfixApply.mjs <元の commit> [--upstream=<ref>]");
    process.exit(2);
  }
  const repo = git(process.cwd(), ["rev-parse", "--show-toplevel"]).trim();
  const r = hotfixApply(repo, sha, upstream);
  for (const p of r.merged) console.log(`merged\t${p}`);
  for (const p of r.deleted) console.log(`deleted\t${p}`);
  for (const p of r.added) console.log(`added\t${p}`);
  for (const p of r.leftOut) console.log(`left-out\t${p}`);
  for (const p of r.lagging) console.log(`lagging\t${p}`);
  for (const x of r.regenerate) console.log(`regenerate\t${x.path}\t${x.command}`);
  for (const p of r.appended) console.log(`appended\t${p}`);
  for (const c of r.renameCandidates) console.log(`rename-candidate\t${c.path}\t${c.line}`);
  if (r.status === "picked") {
    for (const g of r.gaps) console.log(`gap\t${g.kind}\t${g.item}`);
    console.log(`picked\t${r.picked}`);
    console.log(`notes\t${ledgerNotes(r)}`);
    process.exit(0);
  }
  if (r.status === "conflict") {
    for (const p of r.conflicts) console.log(`conflict\t${p}`);
    console.error("hotfixApply: 3 方向でぶつかりました。何も変えていません(/flux の 3 つの選択へ)");
    process.exit(1);
  }
  console.error(`hotfixApply: ${r.message}`);
  process.exit(2);
}
