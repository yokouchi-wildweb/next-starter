// src/domains/core/user/components/admin/AdminUserManageModal/StatusTabContent.tsx

"use client";

import { useState } from "react";
import { useRouter } from "@/lib/unsavedGuard";

import Dialog from "@/components/Overlays/Dialog";
import { useToast } from "@/lib/toast";
import { Block } from "@/components/Layout/Block";
import { Stack } from "@/components/Layout/Stack";
import { Flex } from "@/components/Layout/Flex";
import { Para } from "@/components/TextBlocks/Para";
import { Button } from "@/components/Button/Button";
import { LoadPendingNotice } from "@/components/Overlays/Loading";
import { SelectInput } from "@/components/Input/Select";
import { Input } from "@/components/Input/Input";
import { err } from "@/lib/errors";
import type { User } from "@/domains/core/user/entities";
import type { UserStatus } from "@/domains/core/user/types";
import { USER_STATUS_OPTIONS, formatUserStatusLabel } from "@/domains/core/user/constants/status";
import { useAdminCredentialSummary } from "@/domains/core/auth/hooks/useAdminCredentialSummary";
import type { CredentialLockState } from "@/domains/core/auth/services/client/adminCredentialSummary";
import { useChangeUserStatus } from "@/domains/core/user/hooks/useChangeUserStatus";
import { UserInfoHeader } from "./UserInfoHeader";

type Props = {
  user: User;
  onClose: () => void;
};

const FALLBACK = "(未設定)";

export function StatusTabContent({ user, onClose }: Props) {
  const [selectedStatus, setSelectedStatus] = useState<string>("");
  const [reason, setReason] = useState("");
  const [showConfirm, setShowConfirm] = useState(false);

  const router = useRouter();
  const { showToast } = useToast();
  const { trigger: triggerStatusChange, isMutating } = useChangeUserStatus();
  // ロックの数は自前のパスワードの資格の行が持つ(auth の管理者の資格の要約、D97)
  const {
    data: credentialSummary,
    error: credentialError,
    isLoading: isCredentialLoading,
    mutate: reloadCredential,
  } = useAdminCredentialSummary(user.id);
  // 読めていない間は失敗の回数も「ロックなし」も言わない。ステータスの変更は止めない(状態は分かっていて、ロックを外す手でもある)
  const isLockLoaded = credentialSummary !== undefined;

  const handleReset = () => {
    setSelectedStatus("");
    setReason("");
    setShowConfirm(false);
  };

  const handleClose = () => {
    handleReset();
    onClose();
  };

  const handleChangeClick = () => {
    if (!selectedStatus) return;
    setShowConfirm(true);
  };

  const handleConfirm = async () => {
    if (!selectedStatus) return;
    setShowConfirm(false);

    try {
      await triggerStatusChange({
        userId: user.id,
        data: {
          status: selectedStatus as UserStatus,
          reason: reason.trim() || undefined,
        },
      });
      showToast("ステータスを変更しました", "success");
      handleClose();
      router.refresh();
    } catch (error) {
      showToast(err(error, "ステータスの変更に失敗しました"), "error");
    }
  };

  const confirmContent = (
    <Flex direction="column" gap="lg" className="mt-2">
      <Block className="rounded-md border border-border bg-muted/50 p-4">
        <Flex justify="between" align="center" gap="xl">
          <Block className="flex-1">
            <Para size="xs" tone="muted" className="mb-1">変更前</Para>
            <Para size="sm" className="font-medium">
              {formatUserStatusLabel(user.status, FALLBACK)}
            </Para>
          </Block>
          <Block className="text-muted-foreground">→</Block>
          <Block className="flex-1 text-right">
            <Para size="xs" tone="muted" className="mb-1">変更後</Para>
            <Para size="sm" className="font-medium text-primary">
              {formatUserStatusLabel(selectedStatus as UserStatus, FALLBACK)}
            </Para>
          </Block>
        </Flex>
      </Block>
      {reason.trim() && (
        <Block>
          <Para size="xs" tone="muted" className="mb-1">変更理由</Para>
          <Para size="sm">{reason.trim()}</Para>
        </Block>
      )}
    </Flex>
  );

  // security_locked は連続ログイン失敗で自動遷移するシステム専用ステータス。
  // 管理者の手動操作からは選択不可とし、誤操作を防ぐ。
  // (security_locked からの解除はユーザーを active 等の別ステータスに変更すれば、
  //  auth の節目の項目が資格の行のロックの数も同時に消す)
  const statusOptions = USER_STATUS_OPTIONS.filter(
    (opt) => opt.value !== user.status && opt.value !== "security_locked",
  );

  const lockoutSummary = isLockLoaded
    ? buildLockoutSummary(user, credentialSummary.lock)
    : user.status === "security_locked"
      ? "永続ロック中"
      : null;

  return (
    <>
      <Stack gap="md" padding={{ base: "sm", sm: "md" }}>
        <UserInfoHeader user={user} />

        {lockoutSummary || !isLockLoaded ? (
          <Block className="mt-3 rounded-md border border-border bg-muted/40 p-3">
            <Para size="xs" tone="muted" className="mb-1">
              ロック状況
            </Para>
            {lockoutSummary ? (
              <Para size="sm" className="font-medium">
                {lockoutSummary}
              </Para>
            ) : null}
            {!isLockLoaded ? (
              <LoadPendingNotice
                size="sm"
                isLoading={isCredentialLoading}
                error={credentialError}
                fallbackMessage="ログイン失敗の回数と一時ロックの状態を取得できませんでした"
                onReload={() => void reloadCredential()}
              />
            ) : null}
          </Block>
        ) : null}

        <Stack gap="lg" className="mt-4">
          <Block>
            <Para size="sm" className="mb-2 font-medium">
              変更先ステータス
            </Para>
            <SelectInput
              value={selectedStatus}
              onChange={(value) => setSelectedStatus(String(value ?? ""))}
              options={statusOptions}
              placeholder="ステータスを選択"
            />
            <Para size="xs" tone="muted" className="mt-1">
              「セキュリティロック」は連続ログイン失敗で自動的にセットされるため、手動では選択できません。
            </Para>
          </Block>
          <Block>
            <Para size="sm" className="mb-2 font-medium">
              変更理由（任意）
            </Para>
            <Input
              value={reason}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setReason(e.target.value)}
              placeholder="例: 規約違反のため"
            />
            <Para size="xs" tone="muted" className="mt-1">
              500文字以内
            </Para>
          </Block>
          <Flex gap="md" justify="end" className="mt-4">
            <Button type="button" variant="outline" onClick={handleClose} disabled={isMutating}>
              キャンセル
            </Button>
            <Button
              type="button"
              onClick={handleChangeClick}
              disabled={!selectedStatus || isMutating}
            >
              {isMutating ? "変更中..." : "ステータスを変更"}
            </Button>
          </Flex>
        </Stack>
      </Stack>
      <Dialog
        open={showConfirm}
        onOpenChange={setShowConfirm}
        title="ステータス変更の確認"
        confirmLabel="変更する"
        cancelLabel="キャンセル"
        onConfirm={handleConfirm}
        confirmDisabled={isMutating}
      >
        {confirmContent}
      </Dialog>
    </>
  );
}

/**
 * 表示用にロック状態の要約を組み立てる(状態は users.status、数は自前の資格の行)。
 * - 永続ロック中 / 短期ロック中 / カウントのみ進行中 / なし(null) の 4 状態
 */
function buildLockoutSummary(user: User, lock: CredentialLockState | null): string | null {
  const now = Date.now();
  const lockedUntil = lock?.lockedUntil ? new Date(lock.lockedUntil) : null;
  const failed = lock?.failedLoginCount ?? 0;

  if (user.status === "security_locked") {
    return `永続ロック中 (連続失敗 ${failed} 回)`;
  }
  if (lockedUntil && lockedUntil.getTime() > now) {
    const until = lockedUntil.toLocaleString("ja-JP", {
      hour: "2-digit",
      minute: "2-digit",
    });
    return `一時ロック中 (${until} まで, 失敗 ${failed} 回)`;
  }
  if (failed > 0) {
    const last = lock?.lastFailedLoginAt
      ? `, 直近: ${new Date(lock.lastFailedLoginAt).toLocaleString("ja-JP")}`
      : "";
    return `ロックなし (失敗 ${failed} 回${last})`;
  }
  return null;
}
