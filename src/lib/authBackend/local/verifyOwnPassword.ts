// src/lib/authBackend/local/verifyOwnPassword.ts
// 自前のパスワードの照合。Firebase から持ち込んだハッシュが要るプロジェクトの鍵を、設定(@/lib/firebase)から読んで渡すただ 1 か所。
// 一般の利用者の保存の値に会う所(ログイン・今のパスワードの確認・口 auth の local)はここを通る(lib passwordHash は設定を読まない)

import { firebasePasswordHashKeys } from "@/lib/firebase";
import { verifyPassword } from "@/lib/passwordHash/server";

/** 合えば true、違えば false。鍵の入れ忘れ・違う鍵などこちらの誤りは投げる(lib passwordHash の verifyPassword と同じ) */
export function verifyOwnPassword(password: string, hash: string | null | undefined): Promise<boolean> {
  return verifyPassword(password, hash, firebasePasswordHashKeys());
}
