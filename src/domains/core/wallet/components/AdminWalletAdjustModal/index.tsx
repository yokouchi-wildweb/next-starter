// src/domains/core/wallet/components/AdminWalletAdjustModal/index.tsx

"use client";

import { useEffect, useMemo, useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { useToast } from "@/lib/toast";

import TabbedModal from "@/components/Overlays/TabbedModal";
import { Stack } from "@/components/Layout/Stack";
import { Block } from "@/components/Layout/Block";
import { Flex } from "@/components/Layout/Flex";
import { LoadPendingNotice } from "@/components/Overlays/Loading";
import { Para } from "@/components/TextBlocks/Para";
import { AppForm } from "@/lib/formSuite";
import { ControlledField } from "@/lib/formSuite";
import { ControlledNumberInput, ControlledRadioGroupInput, ControlledTextInput } from "@/lib/formSuite";
import { Button } from "@/components/Button/Button";
import { err } from "@/lib/errors";
import type { User } from "@/domains/core/user/entities";
import { WalletTypeOptions } from "@/domains/core/wallet/constants/walletField";
import { walletConfig, type WalletType } from "@/domains/wallet/config";
import { WalletHistoryChangeMethodOptions } from "@/domains/core/walletHistory/constants/walletHistoryField";
import { useAdjustWallet } from "@/domains/core/wallet/hooks/useAdjustWallet";
import { useWalletBalances } from "@/domains/core/wallet/hooks/useWalletBalances";
import type { WalletAdjustRequestPayload } from "@/domains/core/wallet/services/types";
import { getMetaFieldsByWalletType } from "@/domains/core/wallet/utils/currency";
import { formatBalance } from "@/domains/core/wallet/utils/formatters";

import {
  WalletAdjustDefaultValues,
  WalletAdjustFormSchema,
  type WalletAdjustFormValues,
} from "./formEntities";
import { MetaFieldsSection } from "./MetaFieldsSection";
import { WalletHistoryTabContent } from "./HistoryTabContent";

export { WalletHistoryTabContent } from "./HistoryTabContent";
export { MetaFieldsSection } from "./MetaFieldsSection";

type Props = {
  open: boolean;
  user: User | null;
  onClose: () => void;
  onSuccess?: () => void;
};

const adminFallback = "(未設定)";

const WALLET_TYPE_OPTIONS = WalletTypeOptions.map((option) => ({
  label: option.label,
  value: option.value,
}));

const CHANGE_METHOD_OPTIONS = WalletHistoryChangeMethodOptions.map((option) => ({
  label: option.label,
  value: option.value,
}));

export default function AdminWalletAdjustModal({ open, user, onClose, onSuccess }: Props) {
  const methods = useForm<WalletAdjustFormValues>({
    resolver: zodResolver(WalletAdjustFormSchema),
    mode: "onSubmit",
    shouldUnregister: false,
    defaultValues: WalletAdjustDefaultValues,
  });

  const {
    control,
    reset,
    formState: { isSubmitting },
  } = methods;

  const { showToast } = useToast();
  const { trigger, isMutating } = useAdjustWallet({ revalidateKeys: ["wallets"] });
  const {
    data: walletBalances,
    error: balancesError,
    isLoading: isBalancesLoading,
    mutate: reloadBalances,
  } = useWalletBalances(user?.id);
  const walletType = useWatch({
    control,
    name: "walletType",
  }) as WalletType;
  const changeMethod = useWatch({
    control,
    name: "changeMethod",
  });
  const amountDescription = useMemo(() => {
    if (changeMethod === "SET") {
      return "入力した値に残高を上書きします。ロック残高を下回る値は指定できません。";
    }
    if (changeMethod === "DECREMENT") {
      return "現在の利用可能残高から減算します。";
    }
    return "現在の残高に加算します。";
  }, [changeMethod]);

  useEffect(() => {
    if (open) {
      reset(WalletAdjustDefaultValues);
    }
  }, [open, reset]);

  const lockRef = useRef(false);

  if (!user) {
    return null;
  }

  const handleRequestClose = () => {
    reset(WalletAdjustDefaultValues);
    onClose();
  };

  const submit = async (values: WalletAdjustFormValues) => {
    if (lockRef.current) return;
    lockRef.current = true;

    const payload: WalletAdjustRequestPayload = {
      walletType: values.walletType,
      changeMethod: values.changeMethod,
      amount: Number(values.amount),
      reason: values.reason?.trim() ? values.reason.trim() : undefined,
      meta: createMeta(values),
    };

    const currencyLabel = walletConfig.currency[values.walletType].label;

    try {
      await trigger({ userId: user.id, payload });
      showToast(`${currencyLabel}を更新しました`, "success");
      handleRequestClose();
      onSuccess?.();
    } catch (error) {
      showToast(err(error, `${currencyLabel}の操作に失敗しました`), "error");
      throw error;
    } finally {
      lockRef.current = false;
    }
  };

  const isProcessing = isSubmitting || isMutating;

  // 全通貨の残高を動的に取得・表示
  const balanceDisplay = Object.entries(walletConfig.currency)
    .map(([type, config]) => {
      const balance = walletBalances?.wallets.find((w) => w.type === type)?.balance ?? null;
      return `${config.label}: ${formatBalance(balance)}`;
    })
    .join(" / ");

  const adjustTabContent = (
    <Stack gap="md" padding={{ base: "sm", sm: "md" }}>
      <Stack
        className="rounded-md border border-border bg-card px-4 py-3"
        gap="xs"
      >
        <Flex direction="column" gap="xs">
          <Flex justify="between" align="center" gap="xl" wrap="wrap">
            <Block>
              <Para size="xs" tone="muted">
                対象ユーザー
              </Para>
              <Para>{user.name ?? adminFallback}</Para>
              <Para tone="muted" size="sm">
                {user.email ?? adminFallback}
              </Para>
            </Block>
            <Block className="text-right">
              <Para size="xs" tone="muted">
                現在の残高
              </Para>
              {walletBalances ? (
                <Para size="sm">
                  {balanceDisplay}
                </Para>
              ) : (
                <LoadPendingNotice
                  size="sm"
                  className="justify-end"
                  isLoading={isBalancesLoading}
                  error={balancesError}
                  fallbackMessage="残高を取得できませんでした"
                  onReload={() => void reloadBalances()}
                />
              )}
            </Block>
          </Flex>
        </Flex>
      </Stack>
      <AppForm methods={methods} onSubmit={submit} pending={isProcessing} fieldSpace="lg">
        <ControlledField
          control={control}
          name="walletType"
          label="ウォレット種別"
          renderInput={(field) => (
            <ControlledRadioGroupInput
              field={field}
              options={WALLET_TYPE_OPTIONS}
              displayType="standard"
              buttonSize="sm"
              className="gap-2"
            />
          )}
        />
        <ControlledField
          control={control}
          name="changeMethod"
          label="操作方法"
          description={{
            text: "加算・減算は金額分の増減、セットは残高を指定値に置き換えます。",
            tone: "muted",
            size: "xs",
          }}
          renderInput={(field) => (
            <ControlledRadioGroupInput
              field={field}
              options={CHANGE_METHOD_OPTIONS}
              displayType="standard"
              buttonSize="sm"
              className="gap-2"
            />
          )}
        />
        <ControlledField
          control={control}
          name="amount"
          label="金額"
          description={{ text: amountDescription, tone: "muted", size: "xs" }}
          renderInput={(field) => (
            <ControlledNumberInput
              field={field}
              min={0}
              placeholder="例: 1000"
            />
          )}
        />
        <ControlledField
          control={control}
          name="reason"
          label="理由"
          description={{
            text: "履歴に残り、ユーザーの履歴画面にも表示されます。200文字以内。",
            tone: "muted",
            size: "xs",
          }}
          renderInput={(field) => (
            <ControlledTextInput
              field={field}
              placeholder="例: 不具合補填として付与"
            />
          )}
        />
        <MetaFieldsSection control={control} walletType={walletType} />
        <Flex gap="md" justify="end">
          <Button type="button" variant="outline" onClick={handleRequestClose}>
            キャンセル
          </Button>
          <Button type="submit" disabled={isProcessing}>
            {isProcessing ? "実行中..." : "実行"}
          </Button>
        </Flex>
      </AppForm>
    </Stack>
  );

  return (
    <TabbedModal
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          handleRequestClose();
        }
      }}
      title="所持通貨を操作"
      maxWidth={810}
      height="60vh"
      tabs={[
        { value: "adjust", label: "保有量更新", content: adjustTabContent },
        {
          value: "history",
          label: "操作履歴",
          content: <WalletHistoryTabContent userId={user.id} />,
          forceMount: true,
        },
      ]}
    />
  );
}

function createMeta(values: WalletAdjustFormValues) {
  const metaFields = getMetaFieldsByWalletType(values.walletType);
  const metaEntries: Record<string, string> = {};

  metaFields.forEach(({ name }) => {
    const rawValue = values[name as keyof WalletAdjustFormValues];
    if (typeof rawValue === "string") {
      const trimmed = rawValue.trim();
      if (trimmed.length > 0) {
        metaEntries[name] = trimmed;
      }
    }
  });

  return Object.keys(metaEntries).length ? metaEntries : undefined;
}
