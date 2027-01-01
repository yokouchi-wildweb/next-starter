// src/domains/core/auth/scripts/tasks/lib.firebase-password-import-report.ts
// タスク auth:firebase-password-import が画面に出す日本語の行(まとめ・移さなかった人の id・次の命令)。文を作るだけで、出すのはタスク。
// 結果・実行の記録(task_runs)・誤りの文には入れない。id を出すのは --show-ids の時だけで、メール・名前・Firebase の uid は出さない

import type { AppEnv } from "@/lib/appEnv";

import {
  countsAddUp,
  NOT_MOVED_REASONS,
  type ImportCounts,
  type ImportOutcome,
  type NotMovedPeople,
  type NotMovedReason,
  type ReasonCounts,
} from "../../services/server/identity/firebasePasswordImport";
import type { KeysState } from "./lib.firebase-password-import";

const COMMAND = "pnpm task auth:firebase-password-import";

/** 理由の短い言い方(意味と、その人にすること: ../../Internals.md の「Firebase のパスワードの持ち込み」) */
const REASON_LABELS: Record<NotMovedReason, string> = {
  sharedUid: "1 つのアカウントに利用者が 2 人以上",
  notInDb: "この DB に利用者がいない",
  softDeleted: "管理画面で削除済み",
  admin: "管理者",
  withdrawn: "退会済み",
  pending: "登録の途中",
  ownPassword: "自前のパスワードがもう在る(移した後にログインした人もここ。失敗ではない)",
  disabledAtFirebase: "Firebase で無効",
  emailMismatch: "メールアドレスが Firebase と違う",
  noReadableHash: "Firebase に読めるパスワードが無い",
};

type Row = [name: string, label: string, count: number];
const shown = (rows: Row[]): string[] => rows.filter(([, , count]) => count > 0).map(([name, label, count]) => `  - ${label}(${name}): ${count}`);
const reasonRows = (reasons: ReasonCounts): Row[] => NOT_MOVED_REASONS.map((reason) => [reason, REASON_LABELS[reason], reasons[reason]]);
/** 見出しの下に 0 でない行。1 つも無ければ見出しも出さない */
function group(title: string, rows: string[]): string[] {
  return rows.length > 0 ? [title, ...rows] : [];
}

const isComplete = ({ counts, stopped }: ImportOutcome): boolean => stopped === null && counts.failed === 0 && countsAddUp(counts);

/** 件数のまとめ。移す人の行はいつも、ほかは 0 でない物だけ */
export function summaryLines({ counts, stopped }: ImportOutcome, { dryRun }: { dryRun: boolean }): string[] {
  const c: ImportCounts = counts;
  const moving = c.moved + c.movedFrozen;
  const frozen = c.movedFrozen > 0 ? `(うち停止中・ロック中の人 ${c.movedFrozen})` : "";
  return [
    "",
    dryRun ? "== 試し走りのまとめ(何も書いていません)==" : "== 本実行のまとめ ==",
    ...(stopped ? ["途中で止まりました。下の数は、止まるまでに見た分だけです"] : []),
    `${dryRun ? "本実行で移る人" : "移した人"}: ${moving}${frozen}`,
    ...group(
      "前に移した人(まだ自前のログインをしていない)",
      shown([
        ["refreshed", dryRun ? "Firebase の今のパスワードに合わせ直す" : "Firebase の今のパスワードに合わせ直した", c.refreshed],
        ["unchanged", "そのままで合っている", c.unchanged],
        ["broughtUnchecked", "鍵が無いので比べていない", c.broughtUnchecked],
      ]),
    ),
    ...group(dryRun ? "移らない人" : "移さなかった人", shown(reasonRows(c.notMoved))),
    ...group("前に移したが、今は移さない型の人(前に移したパスワードを残す)", shown(reasonRows(c.broughtKeptBy))),
    ...group(
      "前に移したが、Firebase の側が変わった人(前に移したパスワードを残す)",
      shown([
        ["broughtGone", "アカウントが Firebase に無い", c.broughtGone],
        ["broughtNoPassword", "Firebase のアカウントがパスワードを持たなくなった", c.broughtNoPassword],
      ]),
    ),
    ...(c.failed > 0 ? [`失敗(failed): ${c.failed}(コードは上の記録)`] : []),
  ];
}

/** --show-ids: 理由ごとの利用者の id(1 行に 1 人)。ownPassword は出さず、DB に利用者のいないアカウントは件数だけ */
export function notMovedIdLines(people: readonly NotMovedPeople[], { stopped }: ImportOutcome): string[] {
  const lines: string[] = [];
  for (const brought of [false, true]) {
    for (const reason of NOT_MOVED_REASONS) {
      if (reason === "ownPassword") continue;
      const hit = people.filter((one) => one.brought === brought && one.reason === reason);
      if (hit.length === 0) continue;
      const title = `${REASON_LABELS[reason]}(${reason}${brought ? "、前に移したパスワードは残る" : ""})`;
      if (reason === "notInDb") lines.push(`${title}: ${hit.length} 件(利用者の id は無い)`);
      else lines.push(`${title}:`, ...hit.flatMap(({ userIds }) => userIds.map((id) => `  ${id}`)));
    }
  }
  return [
    "",
    `== 移さなかった人の利用者の id(users.id。この画面だけに出し、記録には残しません)==`,
    ...(stopped ? ["途中で止まったので、全員ではありません"] : []),
    ...(lines.length > 0 ? lines : ["いません"]),
  ];
}

/** 次にすること。本実行の命令を出すのは、最後まで見た試し走りで鍵がそろっている時だけ */
export function nextLines(outcome: ImportOutcome, { dryRun, keys, stage }: { dryRun: boolean; keys: KeysState; stage: AppEnv }): string[] {
  // 守りが --env を引数から外すので、段階から戻す(既定の開発は付けない)
  const env = stage === "development" ? "" : ` --env ${stage}`;
  if (!isComplete(outcome)) return ["", "最後まで済んでいません。上の記録を見てから、同じ命令をもう一度打てます"];
  if (!dryRun) return [];
  if (keys === "ok") return ["", "次に打つ命令(本実行):", `${COMMAND} -- --apply${env}`];
  return [
    "",
    "本実行はまだ始められません(理由は始めに出した行)",
    ...(keys === "unavailable" ? ["先に、Firebase の鍵を読めるようにします(権限など)"] : []),
    "次に打つ命令(鍵を env に入れる。その後に試し走りをもう一度):",
    `pnpm ops setup firebase-password-keys --env ${stage}`,
  ];
}
