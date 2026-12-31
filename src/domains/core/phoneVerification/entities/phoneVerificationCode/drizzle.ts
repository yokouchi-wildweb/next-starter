// src/domains/core/phoneVerification/entities/phoneVerificationCode/drizzle.ts
// サーバーが作って照合する電話番号の確認コード。1 行 = 送った(送ろうとした)コード 1 つ。
// 読み書きは ../../services/server/codeStore.ts だけ。使うのは口 phoneVerification でコードをサーバーが照合する実装を選んだ時だけ(firebase・none では触らない)
// - number_hash / code_hash: サーバーの秘密を使う HMAC。番号もコードもそのままでは残さない(桁が少なく、鍵の無い hash では元が分かる)
// - tries_left: 残りの試せる回数。照らす前に 1 文の UPDATE で 1 つ減らす
// - ended_at: 使った・送れなかった・新しいコードに替わった時刻。null の行だけが使える
// 期限 expires_at を過ぎた行は(終わった行も)増設点 expiryRules の項目 plugs/expiryRules/phoneVerificationCodesPrune.ts が消す

import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { UserTable } from "@/domains/core/user/entities/drizzle";

export const PhoneVerificationCodeTable = pgTable(
  "phone_verification_codes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    user_id: uuid("user_id")
      .notNull()
      .references(() => UserTable.id, { onDelete: "cascade" }),
    number_hash: text("number_hash").notNull(),
    code_hash: text("code_hash").notNull(),
    tries_left: integer("tries_left").notNull(),
    expires_at: timestamp("expires_at", { withTimezone: true }).notNull(),
    ended_at: timestamp("ended_at", { withTimezone: true }),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // その利用者の前のコードを終える時・利用者の削除の時に引く
  (table) => [index("phone_verification_codes_user_created_idx").on(table.user_id, table.created_at)],
);
