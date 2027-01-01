// src/domains/core/user/entities/user/drizzle.ts

import type { UserMetadata } from "./model";
import { USER_ROLES, USER_STATUSES } from "@/domains/core/user/constants";
import { sql } from "drizzle-orm";
import { boolean, index, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const UserRoleEnum = pgEnum("user_role", [...USER_ROLES]);
export const UserStatusEnum = pgEnum("user_status", [...USER_STATUSES]);
export const UserTable = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    // 保存する形は normalizeEmail(src/utils/normalizeEmail.ts)。1 メール 1 アカウント(D73、下の users_email_uq)
    email: text("email"),
    name: text("name"),
    role: UserRoleEnum("role").notNull(),
    status: UserStatusEnum("status").default("pending").notNull(),
    isDemo: boolean("is_demo").default(false).notNull(),
    lastAuthenticatedAt: timestamp("last_authenticated_at", { withTimezone: true }),
    phoneNumber: text("phone_number").unique(),
    phoneVerifiedAt: timestamp("phone_verified_at", { withTimezone: true }),
    avatarUrl: text("avatar_url"),
    signupIp: text("signup_ip"),
    // 管理者がユーザー単位で自由記述メモを残すためのフィールド。
    // 既定では UI 非表示。userConfig.enableUserMemo を true にすると
    // 管理画面のユーザー一覧から編集できる。
    adminMemo: text("admin_memo"),
    // 全セッション失効の境界時刻。getSessionUser で JWT.iat と比較し、
    // iat < sessionsInvalidatedAt なら認可拒否。
    // パスワード変更 / status=banned,security_locked,withdrawn への遷移で now() がセットされる。
    sessionsInvalidatedAt: timestamp("sessions_invalidated_at", { withTimezone: true }),
    metadata: jsonb("metadata").$type<UserMetadata>().default({}).notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (table) => ({
    // 1 メール 1 アカウント(D73): メールの在る行の全部(退会・論理削除の行も)で一意。値は書き手が正規化して書く
    emailUnique: uniqueIndex("users_email_uq").on(table.email).where(sql`email IS NOT NULL`),
    // 同じ Gmail の箱(点違い)を引く索引(D178)。既にある組は触らないので一意にしない。
    // 式と条件は services/server/helpers/emailMatch.ts の sameGmailMailbox と同じ字面
    gmailMailboxIdx: index("users_gmail_mailbox_idx")
      .on(sql`replace(split_part(${table.email}, '@', 1), '.', '')`)
      .where(sql`split_part(email, '@', 2) in ('gmail.com', 'googlemail.com')`),
    // Analytics ユーザーフィルタ用（roles ホワイトリスト + デモ除外サブクエリ）
    roleIdx: index("users_role_idx").on(table.role),
    isDemoIdx: index("users_is_demo_idx").on(table.isDemo),
    // 「利用できる利用者」の述語(services/server/availableUsers.ts)とユーザーグループの条件の部品
    statusIdx: index("users_status_idx").on(table.status),
    deletedAtIdx: index("users_deleted_at_idx").on(table.deletedAt),
    // 最後のログインの時刻の条件(ユーザーグループの部品)
    lastAuthenticatedAtIdx: index("users_last_authenticated_at_idx").on(table.lastAuthenticatedAt),
    // 登録日の期間集計と、管理画面の一覧の既定の並び
    createdAtIdx: index("users_created_at_idx").on(table.createdAt),
    // 管理画面の一覧の更新日順と、差分リフレッシュ（createIncrementalRefresh）の走査
    updatedAtIdx: index("users_updated_at_idx").on(table.updatedAt),
    // 表示名の重複チェック用 (services/server/helpers/nameAvailability.ts)。
    // unique 制約ではなく検索用の expression index。一意性フラグ (userConfig.name.unique)
    // とは独立に常設し、caseInsensitive の両モードで同じ index が効くよう lower() で正規化する
    nameNormIdx: index("users_name_norm_idx").on(sql`lower(btrim(${table.name}))`),
  }),
);
