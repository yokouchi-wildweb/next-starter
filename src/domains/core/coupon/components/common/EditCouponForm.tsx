// src/domains/core/coupon/components/common/EditCouponForm.tsx

"use client";

import { useMemo } from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CouponUpdateSchema } from "@/domains/core/coupon/entities/schema";
import type { CouponUpdateFields } from "@/domains/core/coupon/entities/form";
import type { Coupon } from "@/domains/core/coupon/entities";
import { useUpdateCoupon } from "@/domains/core/coupon/hooks/useUpdateCoupon";
import { CouponTypeOptions } from "@/domains/core/coupon/constants/couponField";
import { useCouponCategories } from "@/domains/core/coupon/hooks/useCouponCategories";
import { categoryFieldPatch } from "./categoryFieldPatch";
import { CouponForm } from "./CouponForm";
import { useRouter } from "@/lib/unsavedGuard";
import { useToast, useLoadingToast } from "@/lib/toast";
import { err } from "@/lib/errors";
import { buildFormDefaultValues } from "@/lib/formSuite";
import type { FieldConfig } from "@/lib/formSuite";
import type { FieldGroup } from "@/lib/formSuite";
import { domainDisplay } from "@/domains/core/coupon/entities/display";
import { PackageDiscountsInput } from "./PackageDiscountsInput";

type Props = {
  coupon: Coupon;
  redirectPath?: string;
};

// 管理画面では公式プロモーションのみ選択可能
const officialOnlyOptions = CouponTypeOptions.filter(opt => opt.value === "official");

// flat 専用フィールドは per_package 時に非表示
const FLAT_ONLY_FIELDS = new Set(["discountType", "discountValue", "maxDiscountAmount"]);

function filterSettingsField(name: string, discountMode?: string): boolean {
  if (discountMode === "per_package" && FLAT_ONLY_FIELDS.has(name)) return false;
  return true;
}

export default function EditCouponForm({ coupon, redirectPath = "/" }: Props) {
  const categoriesQuery = useCouponCategories();
  const { categoryInfoList } = categoriesQuery;

  // buildFormDefaultValues で settings オブジェクトごと defaultValues に入る
  // react-hook-form がドット記法で settings.* を自動解決する
  const methods = useForm<CouponUpdateFields>({
    resolver: zodResolver(CouponUpdateSchema) as Resolver<CouponUpdateFields>,
    mode: "onSubmit",
    shouldUnregister: false,
    defaultValues: buildFormDefaultValues(domainDisplay, coupon) as CouponUpdateFields,
  });

  const selectedCategory = useWatch({ control: methods.control, name: "category" as any }) as string | undefined;

  const discountMode = useWatch({ control: methods.control, name: "settings.discountMode" as any }) as string | undefined;

  // 選択中カテゴリの settingsFields を settings.{name} にプレフィックス変換
  // discountMode に応じて表示フィールドをフィルタリング
  const settingsFields = useMemo<FieldConfig[]>(() => {
    if (!selectedCategory) return [];
    const info = categoryInfoList.find(c => c.value === selectedCategory);
    if (!info?.settingsFields?.length) return [];
    return info.settingsFields
      .filter(f => filterSettingsField(f.name, discountMode))
      .map(f => ({
        ...f,
        name: `settings.${f.name}`,
      }));
  }, [selectedCategory, categoryInfoList, discountMode]);

  // settingsFields がある場合、fieldGroups に動的セクションを追加
  const dynamicFieldGroups = useMemo<FieldGroup[]>(() => {
    const base = domainDisplay.fieldGroups as FieldGroup[];
    if (settingsFields.length === 0) return base;
    return [
      ...base,
      {
        key: "settings",
        label: "カテゴリ設定",
        fields: settingsFields.map(f => f.name),
        bgColor: "#f0fff4",
      },
    ];
  }, [settingsFields]);

  const router = useRouter();
  const { showToast } = useToast();
  const { trigger, isMutating } = useUpdateCoupon();
  useLoadingToast(isMutating, "更新中です…");

  const submit = async (data: CouponUpdateFields) => {
    try {
      await trigger({ id: coupon.id, data });
      showToast("更新しました", "success");
      router.push(redirectPath);
    } catch (error) {
      showToast(err(error, "更新に失敗しました"), "error");
      throw error;
    }
  };

  return (
    <CouponForm
      methods={methods}
      onSubmitAction={submit}
      isMutating={isMutating}
      submitLabel="更新"
      onCancel={() => router.push(redirectPath)}
      fieldPatches={[
        { name: "code", disabled: true },
        { name: "type", disabled: true, options: officialOnlyOptions },
        categoryFieldPatch(categoriesQuery),
      ]}
      insertAfter={
        settingsFields.length > 0
          ? { __last__: settingsFields }
          : undefined
      }
      fieldGroups={dynamicFieldGroups}
      beforeField={{
        "settings.packageDiscounts": <PackageDiscountsInput />,
      }}
      afterField={{ code: null }}
    />
  );
}
