// src/domains/core/auth/services/server/credentialSummary.ts
//
// 資格の要約(auth.credentialSummary、D14・D15(a)): その利用者がパスワードを持つか・使える方法・本人がマイページで変えられるか。
// 画面は providerType で分けずにこれを読む(useCredentialSummary / useAdminCredentialSummary、GET /api/me/credentials・
// GET /api/admin/user/[userId]/credentials)。
// 今の users の列(provider_type・local_password)からの読み替えはここだけ(K3 = 身元と資格の表への切り替えで中身が替わる)。
// ハッシュは読むだけで返さない

import { userService } from "@/domains/core/user/services/server/userService";
import type { AuthMethod } from "@/lib/authBackend/server";

export type CredentialSummary = {
  /** パスワードの資格を持つか(提供元のメールとパスワード、またはハッシュのある自前の資格) */
  hasPassword: boolean;
  /** 使える方法(短い名前、セッションのクレーム amr と同じ語) */
  methods: AuthMethod[];
  /** 本人がマイページの手順でパスワードを変えられるか(今は提供元のメールとパスワードのアカウントだけ) */
  selfPasswordChange: boolean;
};

/** 行の列から要約を読む(今の列の読み替え。K3 で替わる) */
export function summarizeCredentials(row: { providerType: string; localPassword: string | null | undefined }): CredentialSummary {
  switch (row.providerType) {
    case "email":
      return { hasPassword: true, methods: ["pwd", "link"], selfPasswordChange: true };
    case "local": {
      // ハッシュの無い local の行(シミュレーター "simulator:<uuid>" など)は身元も資格も無い
      const hashed = Boolean(row.localPassword);
      return { hasPassword: hashed, methods: hashed ? ["pwd"] : [], selfPasswordChange: false };
    }
    case "custom":
      return { hasPassword: false, methods: ["token"], selfPasswordChange: false };
    default:
      // google.com・yahoo.com・github・apple・microsoft・facebook.com・twitter.com・line・oidc・saml = 外部の提供元のログイン
      return { hasPassword: false, methods: ["oauth"], selfPasswordChange: false };
  }
}

/** 利用者の資格の要約。居なければ null */
export async function getCredentialSummary(userId: string): Promise<CredentialSummary | null> {
  const row = await userService.findByIdWithSecrets(userId);
  return row ? summarizeCredentials(row) : null;
}
