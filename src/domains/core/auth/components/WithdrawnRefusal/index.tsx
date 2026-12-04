// src/domains/core/auth/components/WithdrawnRefusal/index.tsx
// 断る案内の部品(退会者 withdrawn: refuse = withdrawn_refused D63・管理者が削除したメール email_unavailable D122): リンクの着地・本登録フォーム・最初の画面・
// ログインの失敗(email_unavailable)で、サーバーが断った時に
// その場に出す。文言はサーバーの応答(設定 withdrawnRefusal.message)、問い合わせの道があればリンク。値の props だけ

import { Stack } from "@/components/Layout/Stack";
import { Link } from "@/components/Navigation/Link";
import { Para } from "@/components/TextBlocks/Para";
import { authConfig } from "@/domains/core/auth/config";

export type WithdrawnRefusalProps = {
  /** 断る文言(省略 = 設定 withdrawnRefusal.message) */
  message?: string;
  /** 問い合わせの道(サイト内のパス、null = 出さない。省略 = 設定 withdrawnRefusal.contactPath) */
  contactPath?: string | null;
};

const CONTACT_LABEL = "お問い合わせ";

export function WithdrawnRefusal({ message, contactPath }: WithdrawnRefusalProps) {
  const text = message || authConfig.withdrawnRefusal.message;
  const contact = contactPath === undefined ? authConfig.withdrawnRefusal.contactPath : contactPath;
  return (
    <Stack gap="sm" data-slot="withdrawn-refusal">
      <Para tone="destructive" size="sm" className="my-0">
        {text}
      </Para>
      {contact && (
        <Para size="sm" className="my-0">
          <Link href={contact} className="text-primary hover:underline">
            {CONTACT_LABEL}
          </Link>
        </Para>
      )}
    </Stack>
  );
}
