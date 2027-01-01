// scripts/runner/phases/run.mjs — 段階の入口(pnpm check / pnpm generate)
// 実行: node scripts/runner/phases/run.mjs <check|generate> [<対象>] [--phase=<段階>] [--all] [--range=<前>...<先>] [-- <入口への引数>]
//   対象なし = 全部の対象の check(generate)を順に / <対象> = その 1 つ / --phase=<段階>[,<段階>…] = そのどれかに乗る物だけ(phases.json の段階の名前。
//   複数なら after の順に 1 回ずつ、env PHASE はその対象が乗る最初の段階)
//   各対象の入口(phase.json の check / generate のファイル)を、.mjs/.js は node、.ts は tsx(+ server-only の下駄)で起動する。
//   引数は入口にそのまま渡し、env PHASE=<段階 | ->を付ける。引数を取る入口は phase.json の args に形を書く: 無い入口に -- の後を渡すと
//   何も起動せずに止まる(exit 2)。-- の前の知らない旗・2 つ目の対象も同じ。
//   --help / -h(-- の前か、-- の直後)= 対象の入口(対象なし = このファイル)の先頭のコメントを出すだけで、どの入口も起動しない(../usage.mjs)
//   features の機能が閉じていれば飛ばし「機能 <名前> が閉じているので飛ばした」を必ず出す。
//   offline の段階(build・build:post)に乗る対象の check は、DB・外部の env を外し(未設定にする。"" は値なので `??` に残り、
//   "https://${id}.web.app" のような組み立てを壊す)、netGuard.mjs を preload して起動し、外に届こうとしたら落とす。
//   watch の段階(phases.json の "watch": true、今は ship)で選んだ対象のうち phase.json に watch を持つ物は、範囲(上流の追跡先か
//   origin/<枝>、無ければ origin/HEAD との分岐点から HEAD まで + 作業ツリー・未追跡)の変更が watch の glob に当たらなければ飛ばし、
//   飛ばしたことを 1 行出す。範囲が決まらなければ回す。--all で watch を見ずに全部回す。名前で呼んだ対象は watch を見ない。
//   --range=<前>...<先> = 範囲をその 2 点の分岐点から <先> までの差分だけにする(作業ツリー・未追跡は入れない)。/flux が取り込む区間の
//   上流の差分を渡す口(D315: pnpm generate --phase=ship --range=<区間の前>...<区間の merge 先>)。この時の phase.json は取り込む区間の木の
//   宣言として読む(outputs の古い形もそろえて読む、D313)。... の無い値は exit 2
//   リポ = cwd の git の直下(自分の置き場所ではない): 遅れた fork で先端の版を git archive で .flux/tip/<sha>/ に取り出して走らせても(/flux TIP TOOLS)、
//   宣言・入口・features.ts はその fork の木から読む
//   exit 0 = 全部通る(対象なし含む)| 1 = 落ちた・外に届いた | 2 = 宣言・引数の誤り(知らない段階・欄・旗・入口のファイル・after の循環。対象を名指した時は入口の 2 も)
import { spawnSync } from "node:child_process";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { changedFiles, globToRegExp } from "./changed.mjs";
import { MARK } from "./netGuard.mjs";
import { OFFLINE_ENV } from "./offlineEnv.mjs";
import { PhaseError, loadPhases, scanTargets } from "./scan.mjs";
import { helpAsked, isHelp, usageOf } from "../usage.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export { changedFiles, globToRegExp };

/** 機能の開閉: env GATES_FEATURES(JSON、テスト用)か features.ts を tsx で */
function featureStates(repo) {
  if (process.env.GATES_FEATURES) return JSON.parse(process.env.GATES_FEATURES);
  const r = spawnSync("npx", ["tsx", "--import", "./scripts/runner/preload/serverOnly.mjs", "./scripts/runner/phases/features.ts"], { cwd: repo, encoding: "utf8" });
  if (r.status !== 0) throw new PhaseError(`機能の開閉が読めない: ${(r.stderr || r.stdout).trim().split("\n").slice(-2).join(" / ")}`);
  return JSON.parse(r.stdout);
}

/** 対象の入口の起動のしかた: .ts は tsx + server-only の下駄(scripts/runner/preload/entries.test.mjs が確かめる)、ほかは node */
export function command(repo, file, offline) {
  const guard = offline ? ["--import", join(HERE, "netGuard.mjs")] : [];
  if (extname(file) === ".ts") return ["npx", ["tsx", ...guard, "--import", "./scripts/runner/preload/serverOnly.mjs", file]];
  return [process.execPath, [...guard, file]];
}

/** pnpm check / generate 自身の旗か(対象の入口への引数は -- の後) */
const OWN_FLAG = (a) => a === "--all" || a.startsWith("--phase=") || a.startsWith("--range=");

/** 対象の入口への引数の形(pnpm generate cron [-- --plan <hobby|pro>])。取らない入口は対象まで */
const usageLine = (mode, t) => `pnpm ${mode} ${t.name}${t.decl.args?.[mode] ? ` [-- ${t.decl.args[mode]}]` : ""}`;

/** 本体: { code, lines }(テストは scriptsDir・repo・log を渡す) */
export function run(argv, { repo = join(HERE, "../../.."), scriptsDir = join(repo, "scripts"), log = console.log, changed = changedFiles } = {}) {
  const mode = argv[0];
  if (mode !== "check" && mode !== "generate") {
    console.error("usage: pnpm check|generate [<対象>] [--phase=<段階>] [--all] [--range=<前>...<先>] [-- <入口への引数>]");
    return 2;
  }
  const sep = argv.indexOf("--");
  const own = sep < 0 ? argv.slice(1) : argv.slice(1, sep);
  const pass = sep < 0 ? [] : argv.slice(sep + 1);
  const names = own.filter((a) => !a.startsWith("-"));
  const help = helpAsked(own) || isHelp(pass[0]);
  if (help && !names.length) {
    log(usageOf(fileURLToPath(import.meta.url)));
    return 0;
  }
  const strange = help ? [] : [...own.filter((a) => a.startsWith("-") && !OWN_FLAG(a)), ...names.slice(1)];
  if (strange.length) {
    log(`phases: 止まる — 知らない引数 ${strange.join(" ")}(何も起動していません)。対象の入口への引数は -- の後: pnpm ${mode} [<対象>] [--phase=<段階>] [--all] [--range=<前>...<先>] [-- <入口への引数>]`);
    return 2;
  }
  const phase = own.find((a) => a.startsWith("--phase="))?.slice("--phase=".length) ?? null;
  const phaseList = phase ? phase.split(",").map((g) => g.trim()).filter(Boolean) : null;
  const name = names[0] ?? null;
  const all = own.includes("--all");
  const rangeArg = own.find((a) => a.startsWith("--range="));
  const range = rangeArg === undefined ? undefined : rangeArg.slice("--range=".length);
  if (range !== undefined && !/^[^.\s]\S*\.\.\.\S*[^.\s]$/.test(range)) {
    log(`phases: 止まる — --range は <前>...<先>(${JSON.stringify(range)})`);
    return 2;
  }
  let phases;
  let targets;
  try {
    phases = loadPhases(scriptsDir);
    for (const g of phaseList ?? []) if (!(g in phases.phases)) throw new PhaseError(`知らない段階 ${g}(段階は ${Object.keys(phases.phases).join(", ")})`);
    targets = scanTargets(scriptsDir, phases, { strict: range === undefined });
  } catch (e) {
    if (!(e instanceof PhaseError)) throw e;
    log(`phases: 止まる — ${e.message}`);
    return 2;
  }
  if (name && !targets.some((t) => t.name === name)) {
    log(`phases: 対象 ${name} が無い(phase.json を持つ対象: ${targets.map((t) => t.name).join(", ") || "なし"})`);
    return 2;
  }
  if (help) {
    const t = targets.find((x) => x.name === name);
    log(t.decl[mode] ? `${usageLine(mode, t)}\n\n${usageOf(join(t.dir, t.decl[mode]))}` : `phases: ${name} に ${mode} の入口は無い`);
    return 0;
  }
  // explicit の段階(build:post = 組み上がった物が要る)だけに乗る対象は、その段階か名前で呼んだ時だけ回す
  const explicitPhases = Object.entries(phases.phases).filter(([, g]) => g.explicit).map(([n]) => n);
  const onlyExplicit = (t) => (t.decl.phases ?? []).length > 0 && (t.decl.phases ?? []).every((g) => explicitPhases.includes(g));
  const picked = targets.filter((t) => t.decl[mode] && (!name || t.name === name) && (phaseList ? phaseList.some((g) => (t.decl.phases ?? []).includes(g)) : name || !onlyExplicit(t)));
  if (!phase && !name) for (const t of targets.filter((x) => x.decl[mode] && onlyExplicit(x))) log(`phases: ${t.kind}/${t.name}: ${t.decl.phases.join(", ")} だけの対象なので飛ばした(--phase=${t.decl.phases[0]} か名前で回す)`);
  if (!picked.length) {
    log(`phases: ${mode}${phase ? ` --phase=${phase}` : ""}${name ? ` ${name}` : ""}: 対象なし`);
    return 0;
  }
  // 引数を取らない入口に引数を渡しても黙って捨てられ、頼んでいない全部の書き込みが走る: 起動の前に止める
  const refusing = pass.length ? picked.filter((t) => !t.decl.args?.[mode]) : [];
  if (refusing.length) {
    log(`phases: 止まる — 引数 ${pass.join(" ")} を取らない入口: ${refusing.map((t) => t.name).join(", ")}(何も起動していません)。形: ${refusing.map((t) => usageLine(mode, t)).join(" / ")}`);
    return 2;
  }
  let states = null;
  if (picked.some((t) => t.decl.features?.length)) {
    try {
      states = featureStates(repo);
    } catch (e) {
      log(`phases: 止まる — ${e.message}`);
      return 2;
    }
  }
  const offlinePhases = Object.entries(phases.phases).filter(([, g]) => g.offline).map(([n]) => n);
  // watch の段階で選んだ時だけ範囲の変更を読む(1 回)
  const watchPhases = (phaseList ?? []).filter((g) => phases.phases[g]?.watch);
  let changes = null;
  const watched = (t) => !all && !name && t.decl.watch?.length && watchPhases.some((g) => (t.decl.phases ?? []).includes(g));
  if (picked.some(watched)) {
    changes = changed(repo, range === undefined ? {} : { range });
    if (changes.files === null) log(`phases: watch: ${changes.why}ので watch を見ずに全部回す`);
  }
  let code = 0;
  for (const t of picked) {
    const label = `${t.kind}/${t.name}`;
    const closed = (t.decl.features ?? []).filter((f) => states && states[f] === false);
    const unknown = (t.decl.features ?? []).filter((f) => states && !(f in states));
    if (unknown.length) {
      log(`phases: ${label}: 知らない機能 ${unknown.join(", ")}`);
      return 2;
    }
    if (closed.length) {
      log(`phases: ${label}: 機能 ${closed.join(", ")} が閉じているので飛ばした`);
      continue;
    }
    if (watched(t) && changes?.files) {
      const res = t.decl.watch.map(globToRegExp);
      if (!changes.files.some((f) => res.some((re) => re.test(f)))) {
        log(`phases: ${label}: 変更が watch に当たらないので飛ばした(--all で回す)`);
        continue;
      }
    }
    const offline = mode === "check" && (t.decl.phases ?? []).some((g) => offlinePhases.includes(g));
    const env = { ...process.env, PHASE: phaseList?.find((g) => (t.decl.phases ?? []).includes(g)) ?? "-" };
    // watch で選んだ時だけ、その範囲を入口に渡す(PHASE_RANGE = --range の値か "-" = 既定の範囲。changed.mjs の changedFiles で
    // 同じ一覧を読める)。名前で呼んだ時・--all・範囲が決まらない時は渡さない = 入口は全部を見る(D505)
    delete env.PHASE_RANGE;
    if (watched(t) && changes?.files) env.PHASE_RANGE = range ?? "-";
    if (offline) for (const k of Object.keys(env)) if (OFFLINE_ENV.test(k)) delete env[k];
    const [cmd, args] = command(repo, join(t.dir, t.decl[mode]), offline);
    const r = spawnSync(cmd, [...args, ...pass], { cwd: repo, env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    if (r.stdout) process.stdout.write(r.stdout);
    const err = r.stderr ?? "";
    const hit = err.split("\n").find((l) => l.startsWith(MARK));
    process.stderr.write(err.split("\n").filter((l) => !l.startsWith(MARK)).join("\n"));
    if (hit) {
      log(`phases: ${label}: build に宣言した検査が外に届いた(${hit.slice(MARK.length).trim()})。この宣言は拒む: phase.json の phases から offline の段階を外すか、外に届かない検査にする`);
      code = 1;
    } else if (r.status !== 0) {
      log(`phases: ${label}: ${mode} が落ちた(exit ${r.status})`);
      code = name && r.status === 2 ? 2 : 1;   // 名指しの 1 つは入口の「引数の誤り・未検証」(2)をそのまま返す
    } else log(`phases: ${label}: ${mode} 通る`);
  }
  return code;
}

/** CLI のリポ = cwd の git の直下(取れなければ cwd) */
function repoOfCwd() {
  const r = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : process.cwd();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = run(process.argv.slice(2), { repo: repoOfCwd() });
