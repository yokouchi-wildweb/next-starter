// src/domains/core/auth/services/server/identity/backfill/emailCollisions.ts
//
// 確かめ(./check.ts)のメールの重なりの数え方(DB に触らない純粋な部品、D91 (a) D95)。正規化は @/utils/normalizeEmail そのもの
// (前後の空白・NFC・小文字。SQL の btrim は空白しか除かず lower は照合順序に依るので、DB の式では同じ決まりにならない)。
// 呼び手が users の (id, email, role) を束で読んで add に渡し、最後に groups を読む。大文字小文字の違いだけの重なりも 1 組

import { normalizeEmail } from "@/utils/normalizeEmail";

export type EmailCollisionGroup = { email: string; userIds: string[]; roles: string[]; adminGeneral: boolean };

const ADMIN_ROLE = "admin";

export function createEmailCollisionCounter() {
  const byEmail = new Map<string, { userIds: string[]; roles: string[] }>();

  /** users の 1 行(メールが無い・空白だけは数えない) */
  function add(row: { id: string; email: string | null; role: string }): void {
    if (row.email === null) return;
    const email = normalizeEmail(row.email);
    if (email === "") return;
    const found = byEmail.get(email);
    if (found) {
      found.userIds.push(row.id);
      found.roles.push(row.role);
    } else {
      byEmail.set(email, { userIds: [row.id], roles: [row.role] });
    }
  }

  /** 2 人以上の組(メールの順)。adminGeneral = 管理者と一般の利用者の組(D95) */
  function groups(): EmailCollisionGroup[] {
    const result: EmailCollisionGroup[] = [];
    for (const [email, group] of byEmail) {
      if (group.userIds.length < 2) continue;
      const admin = group.roles.some((role) => role === ADMIN_ROLE);
      const general = group.roles.some((role) => role !== ADMIN_ROLE);
      result.push({ email, userIds: group.userIds, roles: group.roles, adminGeneral: admin && general });
    }
    return result.sort((a, b) => (a.email < b.email ? -1 : a.email > b.email ? 1 : 0));
  }

  return { add, groups };
}
