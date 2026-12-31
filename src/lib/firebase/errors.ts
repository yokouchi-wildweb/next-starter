// src/lib/firebase/errors.ts

import { BackendNotConfiguredError } from "@/lib/errors";

/**
 * Firebase が未設定（pnpm ops setup env 直後など、環境変数が空）の状態で Firebase を要する処理に
 * 到達した時に投げられるエラー。
 *
 * - client: NEXT_PUBLIC_FIREBASE_API_KEY / NEXT_PUBLIC_FIREBASE_PROJECT_ID が空
 * - server: MY_SERVICE_ACCOUNT_KEY が空
 *
 * 判定は「未設定」のみ。設定済みで到達不能な場合は Firebase SDK 自身のエラーがそのまま出る
 * （障害を未設定扱いで覆い隠さない）。DatabaseNotConfiguredError (@/lib/drizzle) の Firebase 版で、
 * 共通の親 BackendNotConfiguredError (@/lib/errors) を継ぐ(port "firebase"、side と missing は親の欄)。
 */
export class FirebaseNotConfiguredError extends BackendNotConfiguredError {
  constructor(side: "client" | "server") {
    super(
      side === "client"
        ? "Firebase (client) が未設定です。.env.development に NEXT_PUBLIC_FIREBASE_* を設定してください。"
        : "Firebase Admin が未設定です。.env.development に MY_SERVICE_ACCOUNT_KEY を設定してください。",
      {
        port: "firebase",
        missing:
          side === "client"
            ? ["NEXT_PUBLIC_FIREBASE_API_KEY", "NEXT_PUBLIC_FIREBASE_PROJECT_ID"]
            : ["MY_SERVICE_ACCOUNT_KEY"],
        side,
      },
    );
    this.name = "FirebaseNotConfiguredError";
  }
}

/**
 * Firebase SDK が投げるエラーオブジェクトの中から、指定したコードを持つか判定します。
 *
 * Firebase のエラーは Error を継承した独自クラスであり、`code` プロパティで種類を識別します。
 * このヘルパーでは `code` の存在と型を確認した上で比較することで、安全にハンドリングできます。
 * Firebase Admin SDK の一部では `errorInfo.code` のみにエラーコードが格納されるため、
 * そのケースも含めてチェックする。
 */
type FirebaseErrorLike = {
  code?: unknown;
  errorInfo?: {
    code?: unknown;
  };
};

export function hasFirebaseErrorCode(
  error: unknown,
  expectedCode: string,
): error is FirebaseErrorLike {
  if (typeof expectedCode !== "string") {
    return false;
  }

  if (!error || typeof error !== "object") {
    return false;
  }

  const candidate = error as FirebaseErrorLike;
  const directCode = typeof candidate.code === "string" ? candidate.code : undefined;
  const nestedCode = typeof candidate.errorInfo?.code === "string" ? candidate.errorInfo.code : undefined;

  if (directCode === expectedCode || nestedCode === expectedCode) {
    return true;
  }

  return false;
}
