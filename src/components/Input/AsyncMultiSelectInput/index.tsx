"use client";

// src/components/Input/AsyncMultiSelectInput/index.tsx
//
// 非同期・複数選択ピッカー（Popover 版）。取得エンジンは AsyncOptionSource/useAsyncOptionSource に共通化。
// 構造:
//  - 「選択済み」タブ: ポップオーバー open 時の選択値を session snapshot として保持。
//    解除しても session 中はリスト上に「未選択」として残り、再選択可能。close で破棄、
//    再 open 時は最新の value から作り直す。
//  - 「検索」タブ: 検索クエリ空 → browse モード（全件ページング）。Enter → search モード。
//    候補リストはスクロール末尾近接で自動次ページ取得（無限スクロール）。
//    候補上の選択状態はチェックボックスで反映され、選択済もそのまま検索/閲覧で再表示される。
//  - 選択済の値は label 未解決でも必ず行表示する（Skeleton 代替）。initialOptions の後解決
//    およびリスト fetch 由来の cache は反映され、行のラベルがリアクティブに更新される。
//
// 同じエンジンをモーダル本体として描画する版 = Overlays/AsyncPickerModal。
//
// selectedView(D101、足しただけ。既定 "tabs" = 上のとおり):
//  - "inline": 「選択済み」タブを出さず検索の欄だけ。選んでいる行はチェックのまま、名前の左に「選択中」の印。
//    optionBadge(value) が文字を返す行はその印も並べる(例 除外中 / 含める中)。印は候補のラベルを包んで出す(一覧の部品は変えない)
// 取得は searchFn(page / total)か cursorFn(cursor / nextCursor、D102)のどちらか

import {
  type ComponentProps,
  type HTMLAttributes,
  type MouseEvent,
  useCallback,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { Command, CommandInput } from "@/components/Primitives/Command";
import {
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
} from "@/components/Primitives/Popover";
import { Button } from "@/components/Button/Button";
import {
  normalizeOptionValues,
  toggleOptionValue,
  type OptionPrimitive,
} from "@/components/Input/options";
import { type Options } from "@/components/Input/options";
import { Flex } from "@/components/Layout/Flex";
import { Stack } from "@/components/Layout/Stack";
import { StateTabs, StateTabsContent } from "@/components/Navigation/StateTabs";
import { Span } from "@/components/TextBlocks/Span";
import { SoftBadge } from "@/components/Badge/SoftBadge";
import { cn } from "@/lib/cn";
import type { AsyncSearchParams, AsyncSearchResult, AsyncSearchRankSpec } from "@/components/Input/AsyncOptionSource";

import type { InputSize } from "@/lib/variantOverrides";
import { MultiSelectTrigger } from "@/components/Input/MultiSelectInput";
import {
  AsyncOptionInitialState,
  AsyncOptionList,
  type AsyncOptionRenderer,
  AsyncOptionListFooter,
  PICKER_POPOVER_BODY_CLASS,
  PendingOptionLabel,
  isAsyncOptionInitialState,
  useAsyncOptionSource,
  type AsyncOptionCursorFn,
  usePickerPopoverSide,
  useSelectionSnapshot,
} from "@/components/Input/AsyncOptionSource";

/** 縮めずに出したい中身の高さ（タブ + 検索欄 + 候補リスト max-h-60 + 確定ボタン行） */
const PREFERRED_POPOVER_HEIGHT = 380;

export type AsyncMultiSelectInputProps<T> = {
  /** 現在の値（選択されている値の配列） */
  value?: OptionPrimitive[] | null;
  /** フィールド名 */
  name?: string;
  /** 値変更コールバック */
  onChange: (value: OptionPrimitive[]) => void;
  /** blur コールバック（ポップオーバー閉じた時に発火） */
  onBlur?: () => void;

  // ===== 検索関数 =====
  /** 検索関数（既存のclient.searchをそのまま渡せる）。cursorFn とどちらか 1 つ */
  searchFn?: (params: AsyncSearchParams) => Promise<AsyncSearchResult<T>>;
  /** カーソルで取る口(D102)。searchFn とどちらか 1 つ */
  cursorFn?: AsyncOptionCursorFn<T>;
  /** T → Options に変換 */
  getOptionFromResult: (item: T) => Options;
  /** 検索対象フィールド */
  searchFields?: string[];
  /**
   * キーワード検索時の関連度ランキング（デフォルト: true）。
   * true = サービス既定（defaultSearchRank、無ければ searchFields 等重み）で
   * 「完全一致 > 前置一致 > 語頭一致 > 部分一致」の順に並べる。
   * false = 従来の並び順（サービスの defaultOrderBy）。spec を渡すと重みを個別指定できる。
   * browse モード（searchQuery 無し）には影響しない。Firestore ドメインでは無視される。
   */
  searchRank?: boolean | AsyncSearchRankSpec;

  // ===== オプション =====
  /** 最低入力文字数（デフォルト: 1） */
  minChars?: number;
  /** 1 ページあたりの取得件数（デフォルト: 20）。無限スクロールで複数ページ取得される */
  limit?: number;

  // ===== 初期表示用（編集画面で既存値を表示） =====
  /** 編集時の既存選択肢ラベル（id->label のヒント。未解決時は内部で fallback 表示） */
  initialOptions?: Options[];
  /** 名前がまだ分からない選択中の値の代わりに出す物（既定 = 読み込み中の骨組み）。取れなかった・無くなった時に呼び手が文を渡す */
  unresolvedLabel?: ReactNode;

  // ===== UI =====
  /** トリガーのプレースホルダー */
  placeholder?: string;
  /** 検索欄のプレースホルダー */
  searchPlaceholder?: string;
  /** 結果0件時のメッセージ */
  emptyMessage?: string;
  /** 検索中のメッセージ */
  loadingMessage?: string;

  /** 無効化 */
  disabled?: boolean;
  /** トリガーのクラス名 */
  triggerClassName?: string;
  /** 引き金の高さの段(入力欄・ボタンの size と同じ名前・同じ高さ)@default "md" */
  size?: InputSize;
  /** PopoverContent のクラス名 */
  contentClassName?: string;
  /** PopoverContent の props */
  popoverContentProps?: ComponentProps<typeof PopoverContent>;
  /** 開閉状態（制御モード） */
  open?: boolean;
  /** 開閉状態変更コールバック */
  onOpenChange?: (open: boolean) => void;
  /** 選んだ物の見せ方(D101): tabs = 「選択済み」タブ(既定)/ inline = 検索の欄だけ、選んでいる行に「選択中」の印 */
  selectedView?: "tabs" | "inline";
  /** inline の時、行に添える印の文字(無ければ null)。例 除外中 / 含める中 */
  optionBadge?: (value: OptionPrimitive) => string | null;
  /** 候補の行と「選択済み」の行の表示を差し替える（状態のバッジを並べる等）。
   * item は取得済みの元の行（未取得なら undefined）。トリガーのチップは label のまま */
  renderOption?: AsyncOptionRenderer<T>;
} & Omit<HTMLAttributes<HTMLDivElement>, "children" | "onChange">;

type ActiveTab = "selected" | "search";

export function AsyncMultiSelectInput<T>({
  value,
  name: _name,
  onChange,
  onBlur,
  searchFn,
  cursorFn,
  getOptionFromResult,
  searchFields,
  searchRank = true,
  minChars = 1,
  limit = 20,
  initialOptions,
  unresolvedLabel,
  placeholder = "選択してください",
  searchPlaceholder = "Enterで検索",
  emptyMessage = "該当する項目がありません",
  loadingMessage = "読み込み中...",
  disabled,
  className,
  triggerClassName,
  size = "md",
  contentClassName,
  popoverContentProps,
  open,
  onOpenChange,
  selectedView = "tabs",
  optionBadge,
  renderOption,
  id,
  "aria-describedby": ariaDescribedby,
  "aria-invalid": ariaInvalid,
  ...rest
}: AsyncMultiSelectInputProps<T>) {
  // ---- 開閉 ----
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = typeof open === "boolean";
  const resolvedOpen = isControlled ? open : internalOpen;
  const { side, anchorRef, measure } = usePickerPopoverSide(PREFERRED_POPOVER_HEIGHT);

  // ---- タブ ----
  const [activeTab, setActiveTab] = useState<ActiveTab>("selected");

  // ---- 取得エンジン ----
  const source = useAsyncOptionSource<T>({
    searchFn,
    cursorFn,
    getOptionFromResult,
    searchFields,
    searchRank,
    minChars,
    limit,
    initialOptions,
  });

  // ---- 行の描き分け（呼び手の renderOption に取得済みの元の行を添える） ----
  const { resolveItem } = source;
  const renderRow = useMemo(
    () => (renderOption ? (option: Options) => renderOption(option, resolveItem(option.value)) : undefined),
    [renderOption, resolveItem],
  );

  // ---- 選択済み snapshot（session スコープ） ----
  const selection = useSelectionSnapshot();

  // ---- 派生値 ----
  const selectedValues = normalizeOptionValues(value);
  const selectedCount = selectedValues.length;

  // ラベル解決: initialOptions → cache → Pending 代替
  const { resolveOption } = source;
  const resolveLabel = useCallback(
    (v: OptionPrimitive): Options => resolveOption(v) ?? { value: v, label: unresolvedLabel ?? <PendingOptionLabel /> },
    [resolveOption, unresolvedLabel],
  );

  // 「選択済み」タブで描画する Options 配列
  const selectedSnapshotOptions = useMemo<Options[]>(
    () => selection.snapshot.map(resolveLabel),
    [selection.snapshot, resolveLabel],
  );

  // ---- 開閉 ----
  const { reset } = source;
  const { start: startSnapshot } = selection;
  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (disabled) return;

      if (!isControlled) setInternalOpen(nextOpen);
      onOpenChange?.(nextOpen);

      if (nextOpen) {
        // 下の空きが足りず上の方が広ければ上へ開く（popoverSide.ts）
        measure();
        // session snapshot を current value で初期化
        startSnapshot(normalizeOptionValues(value));
        // デフォルトタブ: 検索（入力フィールドにフォーカスを当てて即タイピング可能にする）
        setActiveTab("search");
        // 検索系を全リセットし browse を fresh fetch
        reset();
      } else {
        onBlur?.();
      }
    },
    [disabled, isControlled, onOpenChange, onBlur, value, reset, startSnapshot, measure],
  );

  // ---- トグル ----
  const { add: addToSnapshot } = selection;
  const handleToggle = useCallback(
    (optionValue: OptionPrimitive) => {
      const current = normalizeOptionValues(value);
      const newValues = toggleOptionValue(current, optionValue);
      const isAdding = newValues.length > current.length;

      // 追加時は snapshot に未収録なら末尾追加（順序固定 / 解除しても残す）。ラベルは cache が保持済み
      if (isAdding) addToSnapshot(optionValue);

      onChange(newValues);
    },
    [onChange, value, addToSnapshot],
  );

  const handleClosePicker = useCallback(() => {
    handleOpenChange(false);
  }, [handleOpenChange]);

  // ---- inline: 候補のラベルに「選択中」と行ごとの印を添える ----
  const selectedKeySet = useMemo(() => new Set(selectedValues.map(String)), [selectedValues]);
  const decorateInline = (option: Options): Options => {
    const badge = optionBadge?.(option.value) ?? null;
    const selected = selectedKeySet.has(String(option.value));
    if (!selected && !badge) return option;
    return {
      ...option,
      label: (
        <Flex align="center" gap="xs" className="min-w-0">
          {selected ? (
            <SoftBadge variant="info" size="sm">
              選択中
            </SoftBadge>
          ) : null}
          {badge ? (
            <SoftBadge variant="muted" size="sm">
              {badge}
            </SoftBadge>
          ) : null}
          <Span size="sm" className="min-w-0 truncate">
            {option.label}
          </Span>
        </Flex>
      ),
    };
  };

  // ---- 候補タブの表示内容 ----
  const renderCandidateList = () => {
    const state = source.activeState;

    if (isAsyncOptionInitialState(state)) {
      return (
        <AsyncOptionInitialState
          state={state}
          loadingMessage={loadingMessage}
          onRetry={source.reloadFirstPage}
        />
      );
    }

    return (
      <AsyncOptionList
        options={selectedView === "inline" ? state.items.map(decorateInline) : state.items}
        selectedValues={selectedValues}
        onToggle={handleToggle}
        emptyMessage={emptyMessage}
        renderOption={renderRow}
        onScroll={source.handleScroll}
        footer={
          <AsyncOptionListFooter
            state={state}
            hasMore={source.hasMore}
            onRetry={source.retryLoadMore}
          />
        }
      />
    );
  };

  // ---- レンダリング ----
  return (
    <div ref={anchorRef} className={cn("w-full", className)} {...rest}>
      <PopoverRoot open={resolvedOpen} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <MultiSelectTrigger
            id={id}
            aria-describedby={ariaDescribedby}
            aria-invalid={ariaInvalid}
            placeholder={placeholder}
            selectedCount={selectedCount}
            open={resolvedOpen}
            disabled={disabled}
            size={size}
            className={triggerClassName}
          />
        </PopoverTrigger>
        <PopoverContent
          align="start"
          side={side}
          onOpenAutoFocus={(e) => {
            // radix の既定（content への focus）を抑止し、CommandInput の autoFocus に委譲
            e.preventDefault();
          }}
          {...popoverContentProps}
          className={cn(
            "w-[min(360px,90vw)] p-0",
            contentClassName,
            popoverContentProps?.className,
          )}
        >
          {/* スクロール領域は候補リストだけ: 上限を中身のルートに付け、flex-col + min-h-0 でリストを縮める */}
          <Stack gap="none" padding="none" className={PICKER_POPOVER_BODY_CLASS}>
            <Command shouldFilter={false} className="min-h-0">
              {selectedView === "inline" ? (
                <Stack gap="none" className="flex min-h-0 flex-col px-2 pt-2">
                  <CommandInput
                    autoFocus
                    placeholder={searchPlaceholder}
                    value={source.searchQuery}
                    onValueChange={source.setSearchQuery}
                    onKeyDown={source.handleSearchKeyDown}
                  />
                  {renderCandidateList()}
                </Stack>
              ) : (
                <StateTabs
                  size="sm"
                  value={activeTab}
                  onValueChange={(v) => setActiveTab(v as ActiveTab)}
                  tabs={[
                    { value: "search", label: "検索" },
                    { value: "selected", label: `選択済み (${selectedCount})` },
                  ]}
                  className="min-h-0 px-2 pt-2"
                  listClassName="w-full"
                >
                  <StateTabsContent value="selected" className="flex min-h-0 flex-col">
                    {selectedSnapshotOptions.length === 0 ? (
                      <Span size="sm" tone="muted" align="center" className="block py-6">
                        選択された項目はありません
                      </Span>
                    ) : (
                      <AsyncOptionList
                        options={selectedSnapshotOptions}
                        selectedValues={selectedValues}
                        onToggle={handleToggle}
                        emptyMessage="選択された項目はありません"
                        renderOption={renderRow}
                      />
                    )}
                  </StateTabsContent>

                  <StateTabsContent value="search" className="flex min-h-0 flex-col">
                    <CommandInput
                      autoFocus
                      placeholder={searchPlaceholder}
                      value={source.searchQuery}
                      onValueChange={source.setSearchQuery}
                      onKeyDown={source.handleSearchKeyDown}
                    />
                    {renderCandidateList()}
                  </StateTabsContent>
                </StateTabs>
              )}
            </Command>
            <Flex
              padding="xs"
              justify="end"
              className="shrink-0 border-t border-border bg-popover"
            >
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={(event: MouseEvent<HTMLButtonElement>) => {
                  event.stopPropagation();
                  handleClosePicker();
                }}
              >
                選択を確定
              </Button>
            </Flex>
          </Stack>
        </PopoverContent>
      </PopoverRoot>
    </div>
  );
}
