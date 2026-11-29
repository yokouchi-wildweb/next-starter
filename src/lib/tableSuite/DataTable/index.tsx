// src/components/Tables/DataTable/index.tsx

"use client";

import React from "react";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  SortableTableHead,
  TableCell,
  CellClickOverlay,
  getCellClickOverlayClassName,
  renderColumnHeader,
  FullWidthRowsAt,
  TableReorderProvider,
  ReorderableRow,
  DragHandleHead,
  useTableReorder,
  InfiniteTableFooter,
} from "../shared";
import { cn } from "@/lib/cn";
import { Block } from "@/components/Layout/Block";
import { Button } from "@/components/Button/Button";
import { InBlock } from "@/components/Layout/InBlock";
import { Span } from "@/components/TextBlocks/Span";
import type {
  TableColumnAlignment,
  TableStylingProps,
  TableCellStyleProps,
  ColumnSortProps,
  RowReorderProps,
  PaddingSize,
  CellAction,
  FullWidthRow,
} from "../types";
import {
  resolveColumnTextAlignClass,
  resolveRowClassName,
  ROW_HEIGHT_CLASS,
  resolvePaddingClass,
  groupFullWidthRowsByIndex,
} from "../types";

export type DataTableColumn<T> = {
  header: React.ReactNode;
  /**
   * ヘッダーに ?アイコン + ホバー説明を添える（HelpTip に合成される）。
   * 集計値・派生値など名前だけでは意味が伝わらない列に使用する。
   */
  headerHelp?: React.ReactNode;
  render: (item: T) => React.ReactNode;
  align?: TableColumnAlignment;
  /**
   * ソート可能にする場合のキー。指定するとヘッダーがクリック可能になる。
   */
  sortKey?: string;
  /**
   * このカラムの水平パディングを上書き
   */
  paddingX?: PaddingSize;
  /**
   * このカラムの垂直パディングを上書き
   */
  paddingY?: PaddingSize;
  /**
   * カラムの幅。CSS の width 値で指定する（例: "200px", "30%", "auto"）。
   * ヘッダー（th）に適用され、テーブルの列幅として反映される。
   */
  width?: string;
  /**
   * セルにクリック可能なオーバーレイを追加する。
   * ホバー時にクリック領域とインジケーターが表示される。
   */
  cellAction?: CellAction<T>;
};

export type RowCursor = "pointer" | "default" | "zoom-in" | "grab";

export type DataTableProps<T> = TableStylingProps<T> &
  TableCellStyleProps &
  ColumnSortProps &
  RowReorderProps<T> & {
    /**
     * Data rows to render. Optional to allow callers to omit until data is loaded
     * without causing runtime errors.
     */
    items?: T[];
    columns: DataTableColumn<T>[];
    getKey?: (item: T, index: number) => React.Key;
    onRowClick?: (item: T) => void;
    /**
     * onRowClick が設定されている場合のホバー時カーソル
     * @default "pointer"
     */
    rowCursor?: RowCursor;
    emptyValueFallback?: string;
    /**
     * 行ホバー時の背景色変更を無効にする
     * @default false
     */
    disableRowHover?: boolean;
    /**
     * 全幅の差し込み行（グループの空き枠表示・区切り・注釈など）。
     * afterIndex 指定でデータ行の間に挿入する。選択・行クリック・ソートの対象外。
     */
    fullWidthRows?: FullWidthRow[];
    /**
     * 表の形。"print" = 印刷の表(スクロールの箱なし・maxHeight / scrollContainerRef は効かない・小さな文字・
     * 素の罫線・行の hover と縞なし)。印刷の場所と window.print() は呼び手が持つ
     * @default "list"
     */
    variant?: "list" | "print";
  };

const ROW_CURSOR_CLASS: Record<RowCursor, string> = {
  pointer: "cursor-pointer",
  default: "cursor-default",
  "zoom-in": "cursor-zoom-in",
  grab: "cursor-grab",
};

export default function DataTable<T>({
  items = [],
  columns,
  getKey = (_, i) => i,
  className,
  maxHeight,
  rowClassName,
  onRowClick,
  rowCursor = "pointer",
  emptyValueFallback,
  scrollContainerRef,
  bottomSentinelRef,
  infiniteFooter,
  rowHeight = "md",
  cellPaddingX = "sm",
  cellPaddingY = "none",
  disableRowHover = false,
  variant = "list",
  fullWidthRows,
  sort,
  onSortChange,
  reorderable,
  guardUnsaved = true,
}: DataTableProps<T>) {
  const resolvedFallback = emptyValueFallback ?? "(未設定)";
  const renderCellContent = (content: React.ReactNode) => {
    if (content) {
      return content;
    }
    return (
      <Span inline tone="muted" className="text-xs font-medium">{resolvedFallback}</Span>
    );
  };

  const resolvedMaxHeight = maxHeight ?? "70vh";
  const isPrint = variant === "print";
  const rowHeightClass = ROW_HEIGHT_CLASS[rowHeight];

  const fullWidthRowsByIndex = React.useMemo(
    () => groupFullWidthRowsByIndex(fullWidthRows, items.length),
    [fullWidthRows, items.length],
  );

  const reorder = useTableReorder({ items, getKey, reorderable, sort, guardUnsaved });
  const fullWidthColSpan = columns.length + (reorder.enabled ? 1 : 0);

  return (
    <Block
      // スクロールの箱の印: 戻る・進むの後に位置が戻る(src/lib/scrollRestore の SCROLL_RESTORE_ATTR、D157。lib の依存は足さず属性の名前で結ぶ)
      data-scroll-restore={isPrint ? undefined : "table"}
      className={cn(isPrint ? "w-full" : "w-full max-w-full overflow-x-auto overflow-y-auto", className)}
      style={isPrint ? undefined : { maxHeight: resolvedMaxHeight }}
      ref={isPrint ? undefined : scrollContainerRef}
    >
      <TableReorderProvider
        active={reorder.active}
        sortableIds={reorder.sortableIds}
        onDragEnd={reorder.handleDragEnd}
      >
      <Table variant={variant}>
        <TableHeader>
          <TableRow disableHover>
            {reorder.enabled && <DragHandleHead />}
            {columns.map((col, idx) => (
              <SortableTableHead
                key={idx}
                sortKey={col.sortKey}
                sort={sort}
                onSortChange={onSortChange}
                style={col.width ? { width: col.width } : undefined}
                className={resolveColumnTextAlignClass(col.align)}
              >
                {renderColumnHeader(col.header, col.headerHelp)}
              </SortableTableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          <FullWidthRowsAt rowsByIndex={fullWidthRowsByIndex} index={-1} colSpan={fullWidthColSpan} />
          {items.map((item, index) => (
            <React.Fragment key={getKey(item, index)}>
            <ReorderableRow
              reorder={reorder}
              item={item}
              rowId={reorder.ids[index]}
              className={cn(
                "group",
                rowHeightClass,
                onRowClick && ROW_CURSOR_CLASS[rowCursor],
                resolveRowClassName(rowClassName, item, { index }),
              )}
              onClick={onRowClick ? () => onRowClick(item) : undefined}
              disableHover={disableRowHover || isPrint}
            >
              {columns.map((col, idx) => (
                <TableCell
                  key={idx}
                  className={cn(
                    resolveColumnTextAlignClass(col.align),
                    resolvePaddingClass(col.paddingX ?? cellPaddingX, col.paddingY ?? cellPaddingY),
                    col.cellAction && "relative group",
                  )}
                >
                  {renderCellContent(col.render(item))}
                  {col.cellAction &&
                    (() => {
                      const indicator =
                        typeof col.cellAction!.indicator === "function"
                          ? col.cellAction!.indicator(item)
                          : col.cellAction!.indicator;

                      // ポップオーバーモード: 共通スタイルを使用
                      if (col.cellAction!.popover) {
                        const fullWidth = col.cellAction!.fullWidth ?? false;
                        const triggerButton = (
                          <Button
                            type="button"
                            variant="none"
                            size="none"
                            iconSizing="none"
                            slot="cell-click-overlay"
                            propagateClick
                            onClick={(e: React.MouseEvent<HTMLButtonElement>) => e.stopPropagation()}
                            className={getCellClickOverlayClassName(fullWidth)}
                            aria-label="詳細を表示"
                          >
                            <InBlock data-slot="cell-click-indicator" className="pointer-events-none">
                              {indicator}
                            </InBlock>
                          </Button>
                        );

                        return col.cellAction!.popover(item, triggerButton);
                      }

                      // コールバックモード（従来）
                      return (
                        <CellClickOverlay
                          onClick={() => col.cellAction!.onClick?.(item)}
                          indicator={indicator}
                          fullWidth={col.cellAction!.fullWidth}
                        />
                      );
                    })()}
                </TableCell>
              ))}
            </ReorderableRow>
            <FullWidthRowsAt rowsByIndex={fullWidthRowsByIndex} index={index} colSpan={fullWidthColSpan} />
            </React.Fragment>
          ))}
        </TableBody>
      </Table>
      </TableReorderProvider>
      {infiniteFooter ? <InfiniteTableFooter {...infiniteFooter} /> : null}
      {bottomSentinelRef ? (
        <Block ref={bottomSentinelRef} aria-hidden="true" className="h-px w-full" />
      ) : null}
    </Block>
  );
}

export * from "./components";
