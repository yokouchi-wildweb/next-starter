// src/domains/core/auth/types/externalIdOwner.ts
// 外部の id の持ち主の受け口 externalIdOwners の項目の型(auth.externalIdOwner)。項目 = <ドメイン>/plugs/externalIdOwners/<名前>.ts の export const owner。
// 外部ログインの戻りで新しい利用者を作る前に、その外部の id(D4 の issuer と subject)を既に別の利用者が持っていないかを聞く(読むだけ)。
// auth は提供元の名前を持たない: 発行元の字面と持ち主の表は項目を差すドメインが持つ

/** 受け口 externalIdOwners の項目 */
export type ExternalIdOwner = {
  /** 答える身元の発行元(提供元のトークンの iss そのままの字面、D4) */
  issuer: string;
  /** その発行元の中の id(subject)を持つ利用者の users.id。誰も持たなければ null */
  ownerOf(subject: string): Promise<string | null>;
};
