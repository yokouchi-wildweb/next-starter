// src/domains/core/user/types/providerAccount.ts
// 受け口 userProviderAccount(ログインのアカウント、0〜1 個、上流は auth が差す)の項目の型。
// user の作成の道(管理者・管理画面の一般利用者・デモ・ソフトデリートからの復元)は身元と資格の表を直に書かず、この項目に頼む
// (依存の向き auth → user を保つ: user は auth を読まない。D3・D15)

import type { DbTransaction } from "@/lib/crud/server";

/** 受け口の項目。書く操作(linkLocalAccount・giveOwnAccount)は行と同じ取引の中で呼ぶ */
export type UserProviderAccountItem = {
  /**
   * 自前の資格の利用者(管理者・自前のパスワードの一般利用者・デモの一般利用者)の身元を、行と同じ取引で書く:
   * 自前の身元(発行元 local、subject = 作り手が決める値)・用途 login の許可・パスワードの資格(passwordHash = ハッシュ)。在れば揃える
   */
  linkLocalAccount(input: { userId: string; subject: string; passwordHash: string }, tx: DbTransaction): Promise<void>;
  /** 自前の身元(subject)。無ければ null(自前のパスワードで入れない利用者) */
  localAccountOf(userId: string, tx?: DbTransaction): Promise<{ subject: string } | null>;
  /**
   * ソフトデリート済みの利用者が持つ、以前の土台のアカウント(自前のパスワードに移る前の Firebase のログインの身元)の subject。
   * 無い・ソフトデリートされていないなら null。自前の身元の有無は見ない(呼び手が localAccountOf を先に見る)
   */
  formerAccountOf(userId: string, tx?: DbTransaction): Promise<{ subject: string } | null>;
  /**
   * 居る利用者に自前の資格(自前の身元・用途 login の許可・パスワードの資格)を持たせる。今までの身元と許可には触らない。
   * 復元では、行を戻した後に同じ取引で呼ぶ(ソフトデリート済みのままなら 404)
   */
  giveOwnAccount(input: { userId: string; passwordHash: string }, tx: DbTransaction): Promise<void>;
  /** 利用者ごとのログインに使える身元の発行元(用途 login の許可のある身元)。身元の無い利用者は空の並び */
  loginIssuersOf(userIds: readonly string[]): Promise<Map<string, string[]>>;
};
