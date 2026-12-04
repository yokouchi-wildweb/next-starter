// src/domains/core/legal/services/server/termsConsents.ts
//
// 規約の同意の記録(D109・D63 (3))。本登録フォームの送信と退会者の戻りで、同意を取る文書(CONSENT_LEGAL_DOCUMENT_KINDS: 利用規約・プライバシーポリシー)
// ごとに 1 行を足す(書き換えない・消さない。利用者が消えれば一緒に消える)。
// 版 = 表示している文書(getLegalDocument)の lastUpdatedAt の文字列そのまま、無ければ enactedAt(sample は事業の素性の launchedAt)。
// 表示と記録が同じ値を読む。版の無い文書(日付が全く無い)は版 "-"(sample で launchedAt も空の時だけ。own は型で日付を持つ)
// 呼び手(auth の本登録の送信)の TX で書く

import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";

import { CONSENT_LEGAL_DOCUMENT_KINDS } from "../../constants";
import { getLegalDocument } from "../../documents";
import { LegalTermsConsentTable } from "../../entities/drizzle";
import type { ConsentLegalDocumentKind } from "../../types";

/** 版の無い文書の版 */
export const UNVERSIONED = "-";

/** 文書の版(lastUpdatedAt → enactedAt → "-") */
export function consentVersionOf(document: { lastUpdatedAt?: string; enactedAt?: string }): string {
  return document.lastUpdatedAt?.trim() || document.enactedAt?.trim() || UNVERSIONED;
}

/** 同意を取る文書と今の版(画面の表示と記録が同じ値)と文書の題名(画面の表示だけ、記録しない。sample = 例文の題名 / own = 上書きの題名) */
export function currentConsentVersions(
  read: (kind: ConsentLegalDocumentKind) => { title: string; lastUpdatedAt?: string; enactedAt?: string } = getLegalDocument,
): Array<{ document: ConsentLegalDocumentKind; version: string; title: string }> {
  return CONSENT_LEGAL_DOCUMENT_KINDS.map((kind) => {
    const document = read(kind);
    return { document: kind, version: consentVersionOf(document), title: document.title };
  });
}

/** 同意の行を足す(同意を取る文書ごとに 1 行、同じ時刻) */
export async function recordTermsConsents(userId: string, tx?: DbTransaction, agreedAt: Date = new Date()): Promise<void> {
  const rows = currentConsentVersions().map((item) => ({ user_id: userId, document: item.document, version: item.version, agreed_at: agreedAt }));
  if (rows.length === 0) return;
  await (tx ?? db).insert(LegalTermsConsentTable).values(rows);
}
