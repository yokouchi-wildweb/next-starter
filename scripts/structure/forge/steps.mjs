// forge の段の並び（純粋）と、段を順に回す runner（段の実行は差し替えられる = テスト用）。
// 順は依存から: 事前検査（何も書かない。作り直せる一覧のずれは見ない）→ 生成（role → dc → 一覧 → extensions → pnpm generate routes、段階の after の順）
// → 事後検査（段階の検査 → テスト → typecheck → lint）→ デプロイ先の検査（生成とは別の段。今は Vercel だけ: vercel.json の cron の検査、vercel.json と vercel.plan は全部のリポに必須）。
// cron は生成しない（pnpm generate cron -- --plan <plan> は別に人が回す）。
// 生成直後に落ちうる検査は route-map だけ（pnpm generate routes で作り直してから見る）。調べた所要時間: typecheck 10〜13 秒、lint 全体 32 秒、ほかは 1 秒前後

/**
 * @typedef {object} Step
 * @property {"pre" | "generate" | "post" | "deploy"} phase
 * @property {string} name 表示名（落ちたときに出す）
 * @property {string} [script] package.json のスクリプト名（pnpm run で回す）
 * @property {string[]} [args] スクリプトに渡す引数
 * @property {string} [hint] 落ちたときに足す直し方
 */

const script = (phase, name, args = []) => ({ phase, name: [name, ...args].join(" "), script: name, args });

/** 段階に乗らない事後のテスト(pnpm test <パス>、1 段 = 1 つの塊): 登録の一覧・保存先の用途・サービスの一覧・コレクションの配線・Screen・配線・機能の段階 */
export const POST_TESTS = [
  ["scripts/structure/registry/tableScan.test.mjs", "scripts/structure/registry/alpha/alpha.test.mjs"],
  ["scripts/structure/registry/check-storage-purposes.test.mjs"],
  ["scripts/structure/registry/serviceRegistry/serviceRegistry.test.mjs"],
  ["scripts/structure/registry/collectionWiring/collectionWiring.test.mjs"],
  ["scripts/structure/routes/screens.test.mjs"],
  ["src/wiring/wiring.test.mjs"],
  ["scripts/structure/proxies/featureGate.test.mjs", "src/featureGate/checks/dependencies.test.mjs"],
];

/**
 * 段の並び。生成器・検査器は段階(scripts/runner/phases)で回す: 各道具の phase.json が乗る段階と順序(after)を持つ
 *   pre = pnpm check --phase=forge:pre(role の宣言・domain の --dry-run・extensions の --no-stale)
 *   generate = pnpm generate --phase=forge:pre,forge:post(after の順 role → domain → registry → extensions → routes。cron は生成しない)
 *   post = pnpm check --phase=forge:post(registry・extensions・地区の地図 district-map・routes の地図)+ 段階に乗らないテスト(pnpm test <パス>、POST_TESTS)と typecheck(・lint)
 *   deploy = pnpm check --phase=deploy(vercel.json・vercel.plan が無ければ cron が直す命令を名指して止まる)
 * @param {{ lint?: boolean }} options
 * @returns {Step[]}
 */
export function buildSteps({ lint = false } = {}) {
  return [
    script("pre", "check", ["--phase=forge:pre"]),
    script("generate", "generate", ["--phase=forge:pre,forge:post"]),
    script("post", "check", ["--phase=forge:post"]),
    ...POST_TESTS.map((paths) => script("post", "test", paths)),
    script("post", "typecheck"),
    ...(lint ? [script("post", "lint")] : []),
    { ...script("deploy", "check", ["--phase=deploy"]), hint: "vercel.json の crons がタスクとずれていれば pnpm generate cron（プラン = repo.json の vercel.plan、無ければ先に pnpm workflow repo-json set vercel.plan <hobby|pro>）で作り直してコミット" },
  ];
}

const PHASE_LABEL = { pre: "事前検査", generate: "生成", post: "事後検査", deploy: "デプロイ先の検査" };

/**
 * 段を順に回し、最初に落ちた段で止まる
 * @param {Step[]} steps
 * @param {{ exec: (step: Step) => boolean, io?: { log: Function, error: Function } }} options exec = 段を回して成否を返す
 * @returns {{ ok: boolean, failed?: Step, ran: string[] }}
 */
export function runSteps(steps, { exec, io = console }) {
  const ran = [];
  for (const [index, step] of steps.entries()) {
    io.log(`\n[forge ${index + 1}/${steps.length}] ${PHASE_LABEL[step.phase]}: ${step.name}`);
    ran.push(step.name);
    if (!exec(step)) {
      const rerun = step.script ? `pnpm ${[step.script, ...step.args].join(" ")} で確かめ、pnpm forge をもう一度` : "pnpm forge をもう一度";
      io.error(`\n✗ forge: ${PHASE_LABEL[step.phase]}「${step.name}」で止まりました。${step.phase === "pre" ? "何も書いていません。" : ""}${step.hint ? `${step.hint}。` : ""}直してから ${rerun}`);
      return { ok: false, failed: step, ran };
    }
  }
  return { ok: true, ran };
}
