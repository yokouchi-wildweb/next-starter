// src/domains/core/auth/services/server/account/emailChange.ts
//
// メールアドレスの変更・登録(auth.account、D81 D90 D91 (f)(h) D58 (1) D65)。依存は createEmailChange に渡す(単体テストは偽物、本物の束は ./index.ts)。
// - requestEmailChange: 新しいアドレスを正規化 → 今と同じ 400 email_unchanged → ほかの利用者(退会者・論理削除の行も = users_email_uq が数える行の全部)が持つ 409 email_taken(Gmail の点違いも同じアドレスと見る、D178。自分のアドレスの点違いへは変えられる)→
//   確かめのリンク(kind email_change、user_id = 本人、文脈 = 行き先)を新しいアドレスへ。古いアドレスは使う時まで触らない。
//   メールの無い利用者も同じ道(『メールを登録』、D91 (f))
// - confirmEmailChange: 『続ける』の POST だけが呼ぶ(セッションは要らない: リンクが本人を運ぶ)。リンクを使い切る → もう一度ぶつかりを確かめる →
//   user の書き手 userService.update(資格の操作の 3 段: 意図 → 提供元のログインの名前(パスワードを持つ人だけ)→ 本体の TX で users.email と意図を閉じる)。
//   users.email が変わるのはここだけ。前にアドレスがあった時だけ、古いアドレスへ知らせ auth.emailChanged(コミットの後、送れなくても変更は止めない)
// ぶつかりの最後の守りは DB の一意 users_email_uq(同時に 2 人が使い切っても片方は 409)

import { DomainError } from "@/lib/errors";
import { sanitizeRedirectPath } from "@/lib/url";
import { normalizeEmail } from "@/utils/normalizeEmail";

import type { ConsumedLink, IssueLinkInput } from "../verificationLinks/types";

/** 使い切った後の既定の行き先(マイページのアカウント) */
export const EMAIL_CHANGE_DEFAULT_DESTINATION = "/mypage/account";

export const EMAIL_TAKEN_MESSAGE = "このメールアドレスはほかのアカウントで使われています。";

/** ほかの利用者が持つアドレス(送る時・使う時) */
export class EmailTakenError extends DomainError {
  constructor() {
    super(EMAIL_TAKEN_MESSAGE, { status: 409, code: "email_taken" });
    this.name = "EmailTakenError";
  }
}

export type EmailChangeDeps = {
  /** 本人の今のアドレス(利用者が居なければ undefined、アドレスが無ければ null) */
  currentEmailOf: (userId: string) => Promise<string | null | undefined>;
  /** 正規化したアドレスと同じ受信箱を持つ利用者の id(論理削除の行も、Gmail は点違いも) */
  holdersOf: (normalizedEmail: string) => Promise<string[]>;
  issueLink: (input: IssueLinkInput<"email_change">) => Promise<{ expiresAt: Date }>;
  consumeLink: (token: string, kind: "email_change") => Promise<ConsumedLink<"email_change">>;
  /** user の書き手でアドレスを書く(提供元のログインの名前 → 本体の 3 段は書き手の中) */
  writeEmail: (userId: string, email: string) => Promise<void>;
  /** 古いアドレスへの知らせ(送りっぱなし) */
  notifyChanged: (oldEmail: string) => void;
};

function toDestination(value: string | null | undefined): string | null {
  if (!value) return null;
  const NONE = "\u0000";
  const sanitized = sanitizeRedirectPath(value, NONE);
  return sanitized === NONE ? null : sanitized;
}

export function createEmailChange(deps: EmailChangeDeps) {
  async function assertFree(userId: string, email: string): Promise<void> {
    const holders = await deps.holdersOf(email);
    if (holders.some((id) => id !== userId)) throw new EmailTakenError();
  }

  /** 新しいアドレスへ確かめのリンクを送る(登録も同じ) */
  async function requestEmailChange(input: { userId: string; email: string; destination?: string | null }): Promise<{ expiresAt: Date }> {
    const email = normalizeEmail(input.email);
    if (!email) throw new DomainError("メールアドレスは必須です", { status: 400 });
    const current = await deps.currentEmailOf(input.userId);
    if (current === undefined) throw new DomainError("ユーザーが見つかりません", { status: 404 });
    if (current && normalizeEmail(current) === email) {
      throw new DomainError("新しいメールアドレスが現在と同じです", { status: 400, code: "email_unchanged" });
    }
    await assertFree(input.userId, email);
    return deps.issueLink({
      kind: "email_change",
      email,
      userId: input.userId,
      context: { destination: toDestination(input.destination) },
    });
  }

  /** リンクを使い切ってアドレスを切り替える(『続ける』の POST) */
  async function confirmEmailChange(input: { token: string }): Promise<{ email: string; destination: string }> {
    const link = await deps.consumeLink(input.token, "email_change");
    if (!link.userId) throw new DomainError("このリンクは無効か、期限が切れています。もう一度やり直してください。", { status: 400, code: "link_invalid" });
    const previous = await deps.currentEmailOf(link.userId);
    if (previous === undefined) throw new DomainError("ユーザーが見つかりません", { status: 404 });
    await assertFree(link.userId, link.email);
    const changed = !previous || normalizeEmail(previous) !== link.email;
    if (changed) await deps.writeEmail(link.userId, link.email);
    if (changed && previous) deps.notifyChanged(previous);
    return { email: link.email, destination: toDestination(link.context?.destination) ?? EMAIL_CHANGE_DEFAULT_DESTINATION };
  }

  return { requestEmailChange, confirmEmailChange };
}
