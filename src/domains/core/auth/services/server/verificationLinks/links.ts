// src/domains/core/auth/services/server/verificationLinks/links.ts
//
// 確かめのリンクの本体(auth.verificationLinks、D8 D65-D67 D83)。依存は createVerificationLinks に渡す(単体テストは偽物、本物の束は ./index.ts)。
// - issueLink: 宛先を正規化 → 宛先ごとの回数(consumeRateLimit、IP ごとはルートの rateLimit。送り直しの間は置かない、D139)→
//   同じ種類 × 宛先の前のリンクを使えなくして新しい行(値はハッシュだけ)→ 取引の後にメール(送れなければ行を消して 500)
// - consumeLink: 『続ける』の POST だけが呼ぶ(GET では使わない、D65)。種類が合い・未使用・期限内の時だけ 1 回通る。
//   無い・使用済み・期限切れ・種類違いは同じ 1 つの誤り(どれかを教えない)
// メールでのログイン(マジックリンク)・番号の確認は無い(D66 D67)

import type { DbTransaction } from "@/lib/crud/server";
import { DomainError } from "@/lib/errors";

import { normalizeEmail } from "@/utils/normalizeEmail";
import type { LinkRecord, VerificationLinkStore } from "./store";
import type { ConsumedLink, IssueLinkInput, VerificationLinkKind } from "./types";

/** リンクの値の URL の道(着地の画面が『続ける』を出す、画面は 02-6 の 30) */
export const VERIFICATION_LINK_PATH = "/auth/continue";

/** 無い・使用済み・期限切れ・種類違いのリンク */
export const INVALID_LINK_MESSAGE = "このリンクは無効か、期限が切れています。もう一度やり直してください。";
export const INVALID_LINK_CODE = "link_invalid";

export const LINK_EMAIL_LIMIT_MESSAGE = "このメールアドレスへの送信が多すぎます。しばらくしてからお試しください。";

export type VerificationLinkDeps = {
  store: VerificationLinkStore;
  config: () => { ttlMinutes: number; perEmail: { windowSeconds: number; limit: number } };
  /** 宛先ごとの回数を数える(true = 通す) */
  countEmail: (kind: VerificationLinkKind, email: string, rule: { windowSeconds: number; limit: number }) => Promise<boolean>;
  /** リンクのメールを送る(投げたら送れなかった) */
  send: (input: { kind: VerificationLinkKind; email: string; url: string; context: unknown }) => Promise<void>;
  baseUrl: () => string;
  newToken: () => string;
  hashToken: (token: string) => string;
  transaction: <T>(fn: (tx: DbTransaction | undefined) => Promise<T>) => Promise<T>;
  now?: () => Date;
};

export function createVerificationLinks(deps: VerificationLinkDeps) {
  const now = deps.now ?? (() => new Date());

  /** リンクを作ってメールで送る。返すのは期限だけ(値はメールの中だけ) */
  async function issueLink<K extends VerificationLinkKind>(input: IssueLinkInput<K>): Promise<{ expiresAt: Date }> {
    const email = normalizeEmail(input.email);
    if (!email) throw new DomainError("メールアドレスは必須です", { status: 400 });
    const config = deps.config();
    const at = now();

    if (!(await deps.countEmail(input.kind, email, config.perEmail))) {
      throw new DomainError(LINK_EMAIL_LIMIT_MESSAGE, { status: 429, code: "link_email_limited" });
    }

    const token = deps.newToken();
    const record: LinkRecord = {
      tokenHash: deps.hashToken(token),
      kind: input.kind,
      email,
      userId: input.userId ?? null,
      context: input.context as LinkRecord["context"],
      expiresAt: new Date(at.getTime() + config.ttlMinutes * 60_000),
    };
    await deps.transaction(async (tx) => {
      await deps.store.voidLive(input.kind, email, at, tx);
      await deps.store.insert(record, at, tx);
    });

    const url = `${deps.baseUrl().replace(/\/$/, "")}${VERIFICATION_LINK_PATH}?${new URLSearchParams({ t: token, k: input.kind }).toString()}`;
    try {
      await deps.send({ kind: input.kind, email, url, context: input.context });
    } catch (error) {
      await deps.store.remove(record.tokenHash);
      // 送る口の生の文は利用者に出さず、サーバーの記録と cause に残す
      console.error(`[auth] 確認のメールを送れませんでした(${input.kind}):`, error);
      throw new DomainError("確認のメールの送信に失敗しました", { status: 500, cause: error });
    }
    return { expiresAt: record.expiresAt };
  }

  /** リンクを使い切って中身を返す(『続ける』の POST だけ)。tx を渡せば呼び手の取引の中で */
  async function consumeLink<K extends VerificationLinkKind>(token: string, kind: K, tx?: DbTransaction): Promise<ConsumedLink<K>> {
    const invalid = () => new DomainError(INVALID_LINK_MESSAGE, { status: 400, code: INVALID_LINK_CODE });
    if (typeof token !== "string" || !token) throw invalid();
    const row = await deps.store.consume(deps.hashToken(token), kind, now(), tx);
    if (!row) throw invalid();
    return { kind, email: row.email, userId: row.userId, context: (row.context ?? {}) as ConsumedLink<K>["context"] };
  }

  return { issueLink, consumeLink };
}
