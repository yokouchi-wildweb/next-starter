// src/domains/core/user/components/admin/AdminUserManageModal/AuthTabContent.tsx

"use client";

import { useState } from "react";
import { useRouter } from "@/lib/unsavedGuard";

import { Stack } from "@/components/Layout/Stack";
import { Block } from "@/components/Layout/Block";
import { Flex } from "@/components/Layout/Flex";
import { Para } from "@/components/TextBlocks/Para";
import { Button } from "@/components/Button/Button";
import { Input } from "@/components/Input/Input";
import { PasswordInput } from "@/components/Input/PasswordInput";
import { useToast } from "@/lib/toast";
import { err } from "@/lib/errors";
import type { User } from "@/domains/core/user/entities";
import { useUpdateUser } from "@/domains/core/user/hooks/useUpdateUser";
import { useSetAccountPassword } from "@/domains/core/auth/hooks/useSetAccountPassword";
import { useAdminCredentialSummary } from "@/domains/core/auth/hooks/useAdminCredentialSummary";
import { formatForDisplay, formatToE164 } from "@/domains/core/user/utils/phoneNumber";
import { UserInfoHeader } from "./UserInfoHeader";
import { passwordRuleSchema } from "@/lib/passwordHash/rule";

// --- 認証方法ラベル ---
// ログインに使える身元の発行元(資格の要約の loginIssuers、auth の身元の表)を名前にする。users の古い列 provider_type は読まない

const ISSUER_LABELS: ReadonlyArray<{ match: (issuer: string) => boolean; label: string }> = [
  { match: (issuer) => issuer === "local", label: "ローカル認証" },
  { match: (issuer) => issuer.startsWith("https://securetoken.google.com/"), label: "Eメール認証" },
  { match: (issuer) => issuer === "https://accounts.google.com", label: "Google" },
  { match: (issuer) => issuer.startsWith("https://access.line.me"), label: "LINE" },
  { match: (issuer) => issuer === "https://x.com", label: "X" },
];

function issuerLabel(issuer: string): string {
  return ISSUER_LABELS.find((entry) => entry.match(issuer))?.label ?? issuer;
}

/** 発行元の並び → 表示(無ければ「なし」) */
function loginMethodsLabel(issuers: readonly string[] | undefined): string {
  if (!issuers || issuers.length === 0) return "なし";
  return [...new Set(issuers.map(issuerLabel))].join("・");
}

// --- セクション共通 ---

type SectionProps = {
  user: User;
  onSuccess: () => void;
};

// --- EmailSection ---

function EmailSection({ user, onSuccess }: SectionProps) {
  const initialEmail = user.email ?? "";
  const [email, setEmail] = useState(initialEmail);
  const { trigger, isMutating } = useUpdateUser();
  const { showToast } = useToast();

  const hasChanged = email.trim() !== initialEmail;

  const handleSave = async () => {
    try {
      await trigger({ id: user.id, data: { email: email.trim() } });
      showToast("メールアドレスを更新しました", "success");
      onSuccess();
    } catch (error) {
      showToast(err(error, "メールアドレスの更新に失敗しました"), "error");
    }
  };

  return (
    <Block>
      <Para size="sm" className="mb-2 font-medium">メールアドレス</Para>
      <Flex gap="md" align="center">
        <Block className="flex-1">
          <Input
            value={email}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)}
            onClear={() => setEmail("")}
            type="email"
            placeholder="example@mail.com"
          />
        </Block>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setEmail(initialEmail)}
          disabled={email === initialEmail || isMutating}
        >
          リセット
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={handleSave}
          disabled={!hasChanged || isMutating}
        >
          {isMutating ? "更新中..." : "保存"}
        </Button>
      </Flex>
    </Block>
  );
}

// --- PasswordSection ---

function PasswordSection({ user, onSuccess }: SectionProps) {
  const [password, setPassword] = useState("");
  const { trigger, isMutating } = useSetAccountPassword();
  const { showToast } = useToast();

  // パスワードの決まりは lib passwordHash の 1 か所(値は削らずに送る: 登録・再設定・ログインと同じバイト列)
  const isValid = passwordRuleSchema.safeParse(password).success;

  const handleSave = async () => {
    try {
      await trigger({ userId: user.id, password });
      showToast("パスワードを更新しました", "success");
      setPassword("");
      onSuccess();
    } catch (error) {
      showToast(err(error, "パスワードの更新に失敗しました"), "error");
    }
  };

  return (
    <Block>
      <Para size="sm" className="mb-2 font-medium">パスワード変更</Para>
      <Flex gap="md" align="center">
        <Block className="flex-1">
          <PasswordInput
            // 対象ユーザーのパスワードを設定する欄。管理者自身の保存済みパスワードを自動入力させない
            autoComplete="new-password"
            value={password}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPassword(e.target.value)}
            placeholder="新しいパスワード（8文字以上）"
          />
        </Block>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setPassword("")}
          disabled={password === "" || isMutating}
        >
          リセット
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={handleSave}
          disabled={!isValid || isMutating}
        >
          {isMutating ? "更新中..." : "保存"}
        </Button>
      </Flex>
    </Block>
  );
}

// --- PhoneSection ---

function PhoneSection({ user, onSuccess }: SectionProps) {
  // 表示はローカル形式（09012345678）、保存時にE.164変換
  const displayValue = user.phoneNumber ? formatForDisplay(user.phoneNumber).replace(/-/g, "") : "";
  const [phoneNumber, setPhoneNumber] = useState(displayValue);
  const { trigger, isMutating } = useUpdateUser();
  const { showToast } = useToast();

  const trimmed = phoneNumber.trim();
  const e164Value = trimmed ? formatToE164(trimmed) : "";
  const hasChanged = trimmed !== "" ? e164Value !== (user.phoneNumber ?? "") : (user.phoneNumber ?? "") !== "";
  // 空の場合はクリア（null送信）、値がある場合はE.164変換後にバリデーション
  const isValid = hasChanged && (trimmed === "" || /^\+[1-9]\d{1,14}$/.test(e164Value));

  const handleSave = async () => {
    try {
      const value = trimmed === "" ? null : e164Value;
      await trigger({ id: user.id, data: { phoneNumber: value } });
      showToast(
        value ? "電話番号を更新しました" : "電話番号をクリアしました",
        "success",
      );
      onSuccess();
    } catch (error) {
      showToast(err(error, "電話番号の更新に失敗しました"), "error");
    }
  };

  return (
    <Block>
      <Para size="sm" className="mb-2 font-medium">電話番号</Para>
      <Flex gap="md" align="center">
        <Block className="flex-1">
          <Input
            value={phoneNumber}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPhoneNumber(e.target.value)}
            onClear={() => setPhoneNumber("")}
            type="tel"
            placeholder="09012345678"
          />
        </Block>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setPhoneNumber(displayValue)}
          disabled={phoneNumber === displayValue || isMutating}
        >
          リセット
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={handleSave}
          disabled={!isValid || isMutating}
        >
          {isMutating ? "更新中..." : trimmed === "" ? "クリア" : "保存"}
        </Button>
      </Flex>
      {trimmed !== "" && !(/^\+[1-9]\d{1,14}$/.test(e164Value)) && (
        <Para size="xs" tone="destructive" className="mt-1">
          有効な電話番号を入力してください（例: 09012345678）
        </Para>
      )}
      {user.phoneVerifiedAt && (
        <Para size="xs" tone="muted" className="mt-1">
          認証済み: {new Date(user.phoneVerifiedAt).toLocaleString("ja-JP")}
        </Para>
      )}
    </Block>
  );
}

// --- AuthTabContent ---

type Props = {
  user: User;
  onClose: () => void;
};

export function AuthTabContent({ user, onClose }: Props) {
  const router = useRouter();
  // パスワードの欄は資格の要約で出し分ける(providerType で分けない)。メール・電話は全員に出す
  const { data: credentials, isLoading: isCredentialsLoading, error: credentialsError } =
    useAdminCredentialSummary(user.id);

  const handleSuccess = () => {
    onClose();
    router.refresh();
  };

  return (
    <Stack gap="md" padding={{ base: "sm", sm: "md" }}>
      <UserInfoHeader
        user={user}
        infoLabel="認証方法"
        infoValue={isCredentialsLoading ? "…" : loginMethodsLabel(credentials?.loginIssuers)}
      />
      <Stack gap="lg" className="mt-4">
        <EmailSection user={user} onSuccess={handleSuccess} />
        {isCredentialsLoading ? (
          <Para tone="muted" size="sm">認証情報を読み込み中...</Para>
        ) : credentialsError ? (
          <Para tone="destructive" size="sm">
            {err(credentialsError, "認証情報の取得に失敗しました")}
          </Para>
        ) : (
          credentials?.hasPassword && <PasswordSection user={user} onSuccess={handleSuccess} />
        )}
        <PhoneSection user={user} onSuccess={handleSuccess} />
      </Stack>
    </Stack>
  );
}
