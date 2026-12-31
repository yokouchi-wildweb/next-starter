// src/domains/core/adminCommand/base/AdminCommandPalette.tsx

"use client";

import { useCallback, useMemo, useState } from "react";
import { ChevronRightIcon } from "lucide-react";

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/Primitives/Command";
import { Flex } from "@/components/Layout/Flex";
import Modal from "@/components/Overlays/Modal";
import { Span } from "@/components/TextBlocks/Span";
import { useAuthSession } from "@/domains/core/auth/hooks/useAuthSession";
import { getRoleCategory } from "@/domains/core/user/constants";
import { filterSearchInput } from "../utils";
import type { CategoryConfig, PaletteView } from "./types";

type AdminCommandPaletteProps = {
  categories: readonly CategoryConfig[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function AdminCommandPalette({ categories, open, onOpenChange }: AdminCommandPaletteProps) {
  const { user } = useAuthSession();
  const [view, setView] = useState<PaletteView>({ type: "root" });
  const [searchValue, setSearchValue] = useState("");

  // ダイアログが閉じたら状態をリセット(前回の render の open と比べて render 中に調整する)
  const [prevOpen, setPrevOpen] = useState(open);
  if (prevOpen !== open) {
    setPrevOpen(open);
    if (!open) {
      setView({ type: "root" });
      setSearchValue("");
    }
  }

  // 検索入力のハンドラ（半角英数字のみに変換）
  const handleSearchChange = useCallback((value: string) => {
    setSearchValue(filterSearchInput(value));
  }, []);

  const closePalette = useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);

  const goBack = useCallback(() => {
    setView({ type: "root" });
  }, []);

  const handleCategorySelect = useCallback((categoryId: string) => {
    setView({ type: "category", categoryId });
  }, []);

  // ArrowRight で選択中の項目を実行（Enterと同じ動作）
  const handleRootKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const selected = document.querySelector<HTMLElement>("[cmdk-item][data-selected='true']");
      selected?.click();
    }
  }, []);

  // 現在選択中のカテゴリを取得
  const selectedCategory = useMemo(() => {
    if (view.type !== "category") return null;
    return categories.find((c) => c.id === view.categoryId) ?? null;
  }, [categories, view]);

  if (!user || getRoleCategory(user.role) !== "admin") {
    return null;
  }

  return (
    // 層を super に上げる(管理のどの画面の重なりより上)。幅は旧 sm:max-w-lg(32rem)、高さは中身の Command に任せる
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="管理者コマンド"
      titleSrOnly
      showCloseButton={false}
      className="overflow-hidden p-0"
      maxWidth="32rem"
      maxHeight={null}
    >

        {/* ルート: カテゴリ一覧 */}
        {view.type === "root" && (
          <Command
            key="root"
            className="[&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group]]:px-2 [&_[cmdk-group]:not([hidden])_~[cmdk-group]]:pt-0 [&_[cmdk-input-wrapper]_svg]:h-5 [&_[cmdk-input-wrapper]_svg]:w-5 [&_[cmdk-input]]:h-12 [&_[cmdk-item]]:px-2 [&_[cmdk-item]]:py-3 [&_[cmdk-item]_svg]:h-5 [&_[cmdk-item]_svg]:w-5"
          >
            <Flex align="center" gap="xs" className="border-b">
              <CommandInput
                placeholder="コマンドを検索..."
                value={searchValue}
                onValueChange={handleSearchChange}
                onKeyDown={handleRootKeyDown}
                inputMode="email"
                autoFocus
              />
            </Flex>
            <CommandList>
              <CommandEmpty>項目が見つかりません</CommandEmpty>
              <CommandGroup heading="カテゴリ">
                {categories.map((category) => (
                  <CommandItem
                    key={category.id}
                    className="group"
                    value={`${category.label} ${category.description ?? ""}`}
                    onSelect={() => handleCategorySelect(category.id)}
                  >
                    {category.icon && <Span inline className="mr-2">{category.icon}</Span>}
                    <Span inline>{category.label}</Span>
                    {category.description && (
                      <Span
                        size="xs"
                        weight="inherit"
                        tone="muted"
                        className="ml-2 group-data-[selected=true]:text-accent-foreground"
                      >
                        {category.description}
                      </Span>
                    )}
                    <ChevronRightIcon className="ml-auto size-4 text-muted-foreground group-data-[selected=true]:text-accent-foreground" />
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        )}

        {/* カテゴリ選択後: カスタムレンダラーを表示 */}
        {view.type === "category" && selectedCategory && (
          <selectedCategory.Renderer
            onClose={closePalette}
            onBack={goBack}
            user={user}
          />
        )}
    </Modal>
  );
}
