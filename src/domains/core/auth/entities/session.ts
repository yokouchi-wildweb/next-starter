// src/domains/auth/entities/session.ts
//
// セッションの値の 2 つの持ち方(auth.sessionTypes):
// - SessionDbValues: リクエストごとに DB から読む値(userId・role・status・isDemo・name)。トークンのクレームは信用しない
// - SessionCarried: トークンが運ぶ値(認証した時刻 authTime・手段 methods・身元 identity)。DB に無い = 発行の時に分かった事実
// SessionUser = SessionDbValues(02-5 で古い列 providerType / providerUid を外した。旧 2 クレームは読まない・型に無い、D105)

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

/** セッションの利用者 = DB の値だけ(古い列 provider_type・provider_uid は運ばない。身元は運ぶ値 identity、02-5) */
export const SessionUserSchema = SessionDbValuesSchema;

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
  // 運ぶ値(auth.sessionClaims、D105): 切り替えの版から必須。無いトークン(K1 より前に出した物)は受け付けない = 1 回ログインし直す
  /** 認証した時刻(Unix epoch 秒) */
  auth_time: z.number().int().positive(),
  /** 認証の手段の短い名前(分からない手段は空) */
  amr: z.array(z.enum(SESSION_AUTH_METHODS)),
  /** 身元(必須。身元の無い道 = デモ(isDemo)だけ載せない) */
  idn: IdentityClaimSchema.optional(),
}).refine((payload) => payload.isDemo || payload.idn !== undefined, { message: "身元(idn)の無いトークンです", path: ["idn"] });

export type SessionDbValues = z.infer<typeof SessionDbValuesSchema>;
export type SessionUser = z.infer<typeof SessionUserSchema>;
export type TokenPayload = z.infer<typeof TokenPayloadSchema>;

/** セッションの身元(クレーム idn) */
export type SessionIdentity = { issuer: string; subject: string };

/** トークンが運ぶ値(必須、D105)。identity null = 身元の無い道(デモだけ) */
export type SessionCarried = {
  authTime: number;
  methods: AuthMethod[];
  identity: SessionIdentity | null;
};

/** 検証済みのトークンのクレームから運ぶ値を読む */
export function carriedFromPayload(payload: Pick<TokenPayload, "auth_time" | "amr" | "idn">): SessionCarried {
  return {
    authTime: payload.auth_time,
    methods: [...payload.amr],
    identity: payload.idn ? { issuer: payload.idn.iss, subject: payload.idn.sub } : null,
  };
}

/** 運ぶ値をトークンのクレームにする(身元の無い道 = デモは idn を書かない) */
export function carriedToClaims(carried: SessionCarried): Pick<TokenPayload, "auth_time" | "amr" | "idn"> {
  return {
    auth_time: carried.authTime,
    amr: [...carried.methods],
    ...(carried.identity ? { idn: { iss: carried.identity.issuer, sub: carried.identity.subject } } : {}),
  };
}

export { SessionUserIdSchema };
