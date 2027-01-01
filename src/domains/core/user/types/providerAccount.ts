// src/domains/core/user/types/providerAccount.ts
// 受け口 userProviderAccount(提供元のアカウント、0〜1 個、上流は auth が差す)の項目の型。
// user の作成の道(管理画面の一般利用者・デモの一般利用者・ソフトデリートからの復元)は提供元を直に呼ばず、この項目に頼む
// (依存の向き auth → user を保つ: user は auth を読まない。D3・D15)

import type { DbTransaction } from "@/lib/crud/server";

/** 作った提供元のアカウント(accountId = 選んだ口の実装のアカウントの id = その身元の subject) */
export type UserProviderAccountRef = {
  accountId: string;
};

/**
 * 資格の操作の意図の手がかり(auth の資格の操作の 3 段、D58 (1))。呼び手は本体の取引で settle に渡して閉じる。
 * null = 意図を積んでいない(自前 local の実装・提供元を呼ばなかった)
 */
export type UserProviderAccountIntent = { intentId: string | null };

/**
 * 作ったアカウント + 意図。localPasswordHash = 自前(local)の実装が作ったアカウントのパスワードのハッシュ(② では何も書かないので、
 * ③ の settle が身元と一緒に資格の行へ書く。提供元の実装では無い)
 */
export type UserProviderAccountHandle = UserProviderAccountRef & UserProviderAccountIntent & { localPasswordHash?: string };

/**
 * 受け口の項目。提供元へ資格を書く操作は 3 段: ①② = 項目の create / setPassword / setLoginEmail(取引の外で呼ぶ)、
 * ③ = 呼び手が本体の取引で DB を書き、settle(intent, userId, tx) で意図を閉じる。行の作成が失敗したら remove(作ったアカウントを消す)。
 * 提供元に写すのは資格だけ(メール・パスワード。表示名と電話番号は写さない、D58 (3))
 */
export type UserProviderAccountItem = {
  /**
   * メールとパスワードの提供元のアカウントを作る。同じメールのアカウントが在れば DomainError 409
   * 「同じメールアドレスのユーザーが既に存在します」、ほかの提供元の誤りは投げる(500)
   */
  create(input: { email: string; password: string }): Promise<UserProviderAccountHandle>;
  /** 作ったアカウントを消して意図を閉じる(行の作成が失敗した時の後始末。在らなくても成功する) */
  remove(account: UserProviderAccountHandle): Promise<void>;
  /**
   * 復元の時のパスワードを提供元に書く。自前(local)の行は何もしない(intentId null。ハッシュは linkLocalAccount が資格の表に書く)。
   * 失敗は DomainError 500
   */
  setPassword(input: { userId: string; password: string }): Promise<UserProviderAccountIntent>;
  /** ログインの名前のメールを提供元に書く(「この値にする」)。提供元がアカウントを持たない行は何もしない。ぶつかりは 409、ほか 500 */
  setLoginEmail(input: { userId: string; email: string }): Promise<UserProviderAccountIntent>;
  /**
   * ③ 本体の取引(tx)で意図を閉じ、作ったアカウントの身元と用途 login の許可を書く(intentId null は何もしない)。
   * create の手がかり(UserProviderAccountHandle)を渡せば、自前の実装のアカウント(localPasswordHash)の身元とパスワードの資格も書く
   */
  settle(intent: UserProviderAccountIntent | UserProviderAccountHandle, userId: string, tx: DbTransaction): Promise<void>;
  /**
   * 自前の資格の利用者(管理者・自前のパスワードの一般利用者・デモの一般利用者)の身元を、行と同じ取引で書く:
   * 自前の身元(発行元 local、subject = 作り手が決める値)・用途 login の許可・パスワードの資格(passwordHash = ハッシュ)。在れば揃える
   */
  linkLocalAccount(input: { userId: string; subject: string; passwordHash: string }, tx: DbTransaction): Promise<void>;
  /** 選んだ口 auth の実装(Firebase など)が持つアカウント(subject)。無い・自前の実装なら null */
  providerAccountOf(userId: string, tx?: DbTransaction): Promise<{ subject: string } | null>;
  /** 自前の身元(subject)。無ければ null(自前のパスワードで入れない利用者) */
  localAccountOf(userId: string, tx?: DbTransaction): Promise<{ subject: string } | null>;
  /**
   * ソフトデリート済みの利用者が持つ、以前の土台のアカウント(口 auth を自前に移した後の、前の実装のログインの身元)の subject。
   * 無い・ソフトデリートされていない・自前を選んでいないなら null。自前の身元の有無は見ない(呼び手が localAccountOf を先に見る)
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
