// src/domains/core/coupon/components/common/categoryFieldPatch.ts
// クーポンの作る・直すフォームの「カテゴリ」の欄の上書き。選択肢を読めるまでは入力の代わりに読み込み中か理由 + 再読み込みを出す
// (空の選択肢を「カテゴリが無い」と見せない)。フォームの値は触らないので、直す時は保存済みのカテゴリと設定のまま保存できる

import type { FieldConfig } from "@/lib/formSuite";
import type { useCouponCategories } from "@/domains/core/coupon/hooks/useCouponCategories";

type CategoriesQuery = Pick<ReturnType<typeof useCouponCategories>, "categories" | "isLoaded" | "isValidating" | "error" | "reload">;

export function categoryFieldPatch(query: CategoriesQuery): Partial<FieldConfig> & { name: string } {
  if (query.isLoaded) return { name: "category", options: query.categories, placeholder: "カテゴリを選択" };
  return {
    name: "category",
    optionsFailure: { error: query.error, onReload: query.reload, isReloading: query.isValidating || !query.error },
  };
}
