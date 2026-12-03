// src/domains/core/auth/services/server/registrationTicket/ticket.ts
//
// 登録の券の本体(auth.registrationTicket、D77 D91 (b) D83)。確かめた人がフォームを出すまでの寿命の短い記録(users の行はまだ作らない)。
// - openTicket(content): 券の値を作り、ハッシュと中身(確かめたメール・入口・外部の身元と受け取った情報・行き先・招待と流入の印)を書く。
//   値は呼び手(ルート)が setTicketCookie で『続ける』を押した(提供元から戻った)ブラウザの httpOnly の Cookie に置く
// - readTicket(token): 期限内の券(無い・期限切れは null) / closeTicket(id, tx): 送ったフォームの取引の中で消す(使えば消す。
//   消せた時だけ true: 同じ券を 2 回送っても 1 回だけ通す)
// 期限切れの残りは増設点 expiryRules の項目 plugs/expiryRules/registrationTicketsPrune.ts が消す
// 依存は createRegistrationTickets に渡す(本物の束は ./index.ts)

import type { DbTransaction } from "@/lib/crud/server";
import { sanitizeRedirectPath } from "@/lib/url";

import type { AuthRegistrationTicketIdentity } from "../../../entities/drizzle";
import { normalizeEmail } from "@/utils/normalizeEmail";
import type { RegistrationTicketStore, TicketRow } from "./store";

/** 券の印(招待のコード・流入の印。T69 が中身を足す) */
export type RegistrationTicketMarks = { invite?: string | null; acquisition?: Record<string, unknown> | null };

export type RegistrationTicketContent = {
  /** 確かめたメール(外部の提供元がメールを返さない時は null、正規化はこの口がする) */
  email: string | null;
  /** 入口(signup・entry …、並びは verificationLinks の SIGNUP_ENTRIES と T69 の流れが決める) */
  entry: string;
  /** 外部の身元で来た時の身元と受け取った情報 */
  identity?: AuthRegistrationTicketIdentity | null;
  /** 登録の後の行き先(同じオリジンの相対パスだけ。ほかは null) */
  destination?: string | null;
  marks?: RegistrationTicketMarks | null;
};

/** 読んだ券 */
export type RegistrationTicket = {
  id: string;
  email: string | null;
  entry: string;
  identity: AuthRegistrationTicketIdentity | null;
  destination: string | null;
  marks: RegistrationTicketMarks | null;
  expiresAt: Date;
  /** 券を開いた時刻 = 本人を確かめた時刻(リンクの『続ける』・提供元からの戻り・パスワードのログイン) */
  createdAt: Date;
};

export type RegistrationTicketDeps = {
  store: RegistrationTicketStore;
  ttlMinutes: () => number;
  newToken: () => string;
  hashToken: (token: string) => string;
  now?: () => Date;
};

/** 行き先を同じオリジンの相対パスに絞る(だめなら null) */
function toDestination(value: string | null | undefined): string | null {
  if (!value) return null;
  const NONE = "\u0000";
  const sanitized = sanitizeRedirectPath(value, NONE);
  return sanitized === NONE ? null : sanitized;
}

function toTicket(row: TicketRow): RegistrationTicket {
  return {
    id: row.id,
    email: row.email,
    entry: row.entry,
    identity: row.identity ?? null,
    destination: row.destination,
    marks: (row.marks as RegistrationTicketMarks | null) ?? null,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

export function createRegistrationTickets(deps: RegistrationTicketDeps) {
  const now = deps.now ?? (() => new Date());

  /** 券を作る。返す token は Cookie に置く平文(表にはハッシュだけ) */
  async function openTicket(content: RegistrationTicketContent, tx?: DbTransaction): Promise<{ token: string; ticket: RegistrationTicket }> {
    const at = now();
    const token = deps.newToken();
    const email = content.email ? normalizeEmail(content.email) || null : null;
    const row = await deps.store.insert(
      {
        token_hash: deps.hashToken(token),
        email,
        entry: content.entry,
        identity: content.identity ?? null,
        destination: toDestination(content.destination),
        marks: content.marks ?? null,
        expires_at: new Date(at.getTime() + deps.ttlMinutes() * 60_000),
      },
      at,
      tx,
    );
    return { token, ticket: toTicket(row) };
  }

  /** Cookie の値から期限内の券を読む(無い・期限切れは null) */
  async function readTicket(token: string | null | undefined, tx?: DbTransaction): Promise<RegistrationTicket | null> {
    if (!token) return null;
    const row = await deps.store.findLive(deps.hashToken(token), now(), tx);
    return row ? toTicket(row) : null;
  }

  /** 使った券を消す(フォームの取引の中で)。消せた = true(同じ券の 2 回目の送信は false) */
  async function closeTicket(id: string, tx?: DbTransaction): Promise<boolean> {
    return deps.store.remove(id, tx);
  }

  return { openTicket, readTicket, closeTicket };
}
