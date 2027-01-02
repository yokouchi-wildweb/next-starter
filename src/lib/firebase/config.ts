// src/lib/firebase/config.ts
//
// Firebase の設定(既定 + 上書き)。上書きは src/config/lib/firebase.config.ts(@lib-config/firebase)の 1 ファイル。
// 置き方: src/lib/README.md「設定の届け方」。合成: @/lib/defineConfig
// - 公開してよい値(FirebasePublicConfig): 上書きに env の NEXT_PUBLIC_FIREBASE_* をその字面で書く(client ではビルド時に埋め込まれる)
// - サーバーだけの値(FirebaseServerConfig): 呼んだ時に読む関数で受ける(読み込み時には読まない)。呼ぶのは serviceAccountKey が ./server の中だけ、passwordHashKeys が firebasePasswordHashKeys だけ
// アナリティクスの測定 ID(measurementId)の欄は持たない: アクセス解析は Google タグの 1 本(@/lib/webTracking、docs/setup/services/firebase.md)
// lib の中では env を読まない(読むのは上書きのファイルだけ)。空の値 = 未設定(isFirebaseClientConfigured / isFirebaseServerConfigured が false)

import { defineConfig, type OverrideOf } from "@/lib/defineConfig";
import override from "@lib-config/firebase";

/** client と server の両方が読む公開の値(Firebase コンソールの Web アプリの設定) */
export type FirebasePublicConfig = {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
};

/** サーバーだけの値。関数は使う時に呼ぶ */
export type FirebaseServerConfig = {
  /** サービスアカウントの鍵(JSON の文字列)を返す。空・undefined = Admin は未設定 */
  serviceAccountKey: () => string | undefined;
  /**
   * Firebase から持ち込んだパスワードのハッシュを照らすプロジェクトの鍵 4 つ(コンソールの「パスワード ハッシュのパラメータ」)。
   * 空・undefined = 未設定(持ち込みをしていないリポは空のまま)
   */
  passwordHashKeys: {
    signerKey: () => string | undefined;
    saltSeparator: () => string | undefined;
    rounds: () => string | undefined;
    memCost: () => string | undefined;
  };
};

export type FirebaseConfig = FirebasePublicConfig & FirebaseServerConfig;

const defaults: FirebaseConfig = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: "",
  serviceAccountKey: () => undefined,
  passwordHashKeys: {
    signerKey: () => undefined,
    saltSeparator: () => undefined,
    rounds: () => undefined,
    memCost: () => undefined,
  },
};

export const firebaseConfigDef = defineConfig(defaults, { label: "firebase" });

/** 上書きのファイルの型(`export default { ... } satisfies FirebaseOverride`) */
export type FirebaseOverride<E extends object = Record<never, never>> = OverrideOf<typeof firebaseConfigDef, E>;

/** 合成済みの設定(読み込み時に 1 回作る。鍵の関数はここでは呼ばない) */
export const firebaseConfig: FirebaseConfig = firebaseConfigDef.compose(override);

/** パスワードのハッシュの鍵 4 つの今の値(読めた字面のまま。空かどうかは使う側が見る) */
export type FirebasePasswordHashKeys = Record<keyof FirebaseServerConfig["passwordHashKeys"], string | undefined>;

/** 鍵 4 つを呼んだ時点で読む。サーバーの中でだけ呼ぶ(client では env が無いので、どれも undefined) */
export function firebasePasswordHashKeys(config: FirebaseConfig = firebaseConfig): FirebasePasswordHashKeys {
  const { signerKey, saltSeparator, rounds, memCost } = config.passwordHashKeys;
  return { signerKey: signerKey(), saltSeparator: saltSeparator(), rounds: rounds(), memCost: memCost() };
}
