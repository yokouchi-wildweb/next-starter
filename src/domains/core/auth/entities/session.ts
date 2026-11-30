// src/domains/auth/entities/session.ts
//
// セッションの値の 2 つの持ち方(auth.sessionTypes):
// - SessionDbValues: リクエストごとに DB から読む値(userId・role・status・isDemo・name)。トークンのクレームは信用しない
// - SessionCarried: トークンが運ぶ値(認証した時刻 authTime・手段 methods・身元 identity)。DB に無い = 発行の時に分かった事実
// SessionUser = SessionDbValues + providerType / providerUid(K3 まで残す。今の読み手の形を変えない)

import { z } from "zod";

import { UserCoreSchema } from "@/domains/core/user/entities/schema";
import type { AuthMethod } from "@/lib/authBackend/server";

/**
 * クレーム amr の語彙(持ち主は lib/authBackend の AUTH_METHODS。entities は画面からも読まれうるので、サーバーの入口の値を読まず
 * 型で突き合わせる: 片方にだけある名前は下の 2 行が型の誤りにする)
 */
const SESSION_AUTH_METHODS = ["pwd", "link", "sms", "oauth", "token"] as const satisfies readonly AuthMethod[];
type MissingMethod = Exclude<AuthMethod, (typeof SESSION_AUTH_METHODS)[number]>;
const _allMethodsListed: [MissingMethod] extends [never] ? true : MissingMethod = true;
void _allMethodsListed;

const SessionUserIdSchema = z
  .string({ required_error: "ユーザー ID が不足しています" })
  .trim()
  .min(1, { message: "ユーザー ID が不足しています" });

export const SessionDbValuesSchema = z.object({
  userId: SessionUserIdSchema,
  role: UserCoreSchema.shape.role,
  status: UserCoreSchema.shape.status,
  isDemo: UserCoreSchema.shape.isDemo,
  name: UserCoreSchema.shape.name,
});

export const SessionUserSchema = SessionDbValuesSchema.extend({
  providerType: UserCoreSchema.shape.providerType,
  providerUid: UserCoreSchema.shape.providerUid,
});

/** 身元の一意の鍵(D4): iss = 発行者(提供元のトークンの iss をそのまま・自前は "local"・iss の無い手段は項目が宣言した固定の文字列)、sub = その発行者の中の id */
const IdentityClaimSchema = z.object({
  iss: z.string().min(1),
  sub: z.string().min(1),
});

export const TokenPayloadSchema = SessionUserSchema.omit({
  userId: true,
}).extend({
  sub: SessionUserIdSchema,
  expiresAt: z
    .string({ required_error: "トークンの有効期限が不足しています" })
    .datetime({ message: "トークンの有効期限が不正です" }),
  // jose の SignJWT.setIssuedAt() が自動付与する Unix epoch (秒)。
  // セッション失効判定 (resolveSessionUser) で DB.sessions_invalidated_at と比較される。
  iat: z.number().int().positive(),
  // 運ぶ値(auth.sessionClaims)。無いトークン(この形より前に出した物)も受け、強さ不明として扱う
  /** 認証した時刻(Unix epoch 秒) */
  auth_time: z.number().int().positive().optional(),
  /** 認証の手段の短い名前 */
  amr: z.array(z.enum(SESSION_AUTH_METHODS)).optional(),
  /** 身元(身元の無い道 = デモ・システムの信頼では載せない) */
  idn: IdentityClaimSchema.optional(),
});

export type SessionDbValues = z.infer<typeof SessionDbValuesSchema>;
export type SessionUser = z.infer<typeof SessionUserSchema>;
export type TokenPayload = z.infer<typeof TokenPayloadSchema>;

/** セッションの身元(クレーム idn) */
export type SessionIdentity = { issuer: string; subject: string };

/**
 * トークンが運ぶ値。authTime null = 強さ不明(新しいクレームの無いトークン・身元の証しの無い道): ログインとしては有効、
 * 段上げ(step-up)の条件は満たさない(K3 まで)
 */
export type SessionCarried = {
  authTime: number | null;
  methods: AuthMethod[];
  identity: SessionIdentity | null;
};

/** 強さ不明(新しいクレームの無いトークンを読んだ時の値) */
export const UNKNOWN_CARRIED: SessionCarried = Object.freeze({ authTime: null, methods: [], identity: null }) as SessionCarried;

/** 検証済みのトークンのクレームから運ぶ値を読む(無いクレームは強さ不明の値) */
export function carriedFromPayload(payload: Pick<TokenPayload, "auth_time" | "amr" | "idn">): SessionCarried {
  return {
    authTime: payload.auth_time ?? null,
    methods: payload.amr ? [...payload.amr] : [],
    identity: payload.idn ? { issuer: payload.idn.iss, subject: payload.idn.sub } : null,
  };
}

/** 運ぶ値をトークンのクレームにする(分からない値は書かない。身元の無い道は idn を書かない) */
export function carriedToClaims(carried: SessionCarried): Pick<TokenPayload, "auth_time" | "amr" | "idn"> {
  return {
    ...(carried.authTime !== null ? { auth_time: carried.authTime } : {}),
    ...(carried.methods.length > 0 ? { amr: [...carried.methods] } : {}),
    ...(carried.identity ? { idn: { iss: carried.identity.issuer, sub: carried.identity.subject } } : {}),
  };
}

export { SessionUserIdSchema };
