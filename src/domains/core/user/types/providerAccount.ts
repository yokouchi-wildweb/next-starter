// src/domains/core/user/types/providerAccount.ts
// 受け口 userProviderAccount(提供元のアカウント、0〜1 個、上流は auth が差す)の項目の型。
// user の作成の道(管理画面の一般利用者・デモの一般利用者・ソフトデリートからの復元)は提供元を直に呼ばず、この項目に頼む
// (依存の向き auth → user を保つ: user は auth を読まない。D3・D15)

import type { UserProviderType } from "./index";

/** 作った提供元のアカウント = 行の provider_type・provider_uid(今の users の列。K3 で身元の表へ) */
export type UserProviderAccountRef = {
  providerType: UserProviderType;
  providerUid: string;
};

export type UserProviderAccountItem = {
  /**
   * メールとパスワードの提供元のアカウントを作る。同じメールのアカウントが在れば DomainError 409
   * 「同じメールアドレスのユーザーが既に存在します」、ほかの提供元の誤りは投げる(500)
   */
  create(input: { email: string; password: string; displayName?: string }): Promise<UserProviderAccountRef>;
  /** 作ったアカウントを消す(行の作成が失敗した時の後始末。在らなくても成功する) */
  remove(account: UserProviderAccountRef): Promise<void>;
  /**
   * 復元の時のパスワードと表示名を提供元に書く。自前(local)の行は何もしない(ハッシュは user が行に書く)。
   * 失敗は DomainError 500
   */
  setPassword(account: UserProviderAccountRef & { password: string; displayName?: string }): Promise<void>;
};
