// src/lib/tableSuite/EditableGridTable/index.tsx

"use client";

import React from "react";

import { Lock, PencilLine } from "lucide-react";

import { cn } from "@/lib/cn";
import { Block } from "@/components/Layout/Block";
import { InBlock } from "@/components/Layout/InBlock";
import { Span } from "@/components/TextBlocks/Span";
import { useUnsavedGuard, useUnsavedTasks } from "@/lib/unsavedGuard";

import {
  Table,
  TableBody,
  TableHeader,
  SortableTableHead,
  TableRow,
  renderColumnHeader,
  TableReorderProvider,
  ReorderableRow,
  DragHandleHead,
  useTableReorder,
  InfiniteTableFooter,
} from "../shared";
import { resolveColumnTextAlignClass, resolveRowClassName, ROW_HEIGHT_CLASS } from "../types";
import type { EditableGridColumn, EditableGridTableProps } from "./types";
import { EditableGridCell } from "./components/EditableGridCell";
import { EDIT_GUARD_REASON, createDraftCells, editUnsavedGuard } from "./utils/editGuard";

type KeyedRow<T> = {
  row: T;
  rowKey: React.Key;
  rowIndex: number;
};

export default function EditableGridTable<T>({
  items = [],
  columns,
  getKey = (_, index) => index,
  className,
  maxHeight,
  rowClassName,
  onCellChange,
  emptyValueFallback = "(未設定)",
  tableLayout = "auto",
  rowHeight = "md",
  cellPaddingX = "sm",
  cellPaddingY = "none",
  headerIconMode = "readonly",
  highlightReadonlyCells = true,
  scrollContainerRef,
  bottomSentinelRef,
  infiniteFooter,
  disableRowHover = false,
  sort,
  onSortChange,
  reorderable,
  guardUnsaved = true,
}: EditableGridTableProps<T>) {
  // 未保存の守り: 書きかけのセルがある間 + onCellChange の保存待ちの間(理由 = 未保存)
  const [draftCount, setDraftCount] = React.useState(0);
  const [draftCells] = React.useState(() => createDraftCells(setDraftCount));
  const guard = editUnsavedGuard({ draftCount, guardUnsaved });
  useUnsavedGuard(guard.when, { reason: guard.reason });
  const saving = useUnsavedTasks({ when: guardUnsaved, reason: EDIT_GUARD_REASON });

  const keyedRows = React.useMemo<KeyedRow<T>[]>(
    () =>
      items.map((row, rowIndex) => ({
        row,
        rowIndex,
        rowKey: getKey(row, rowIndex),
      })),
    [getKey, items],
  );

  const renderHeaderIcon = React.useCallback(
    (column: EditableGridColumn<T>) => {
      if (column.editorType === "action") {
        return null;
      }

      if (headerIconMode === "none") {
        return null;
      }

      const shouldShowReadonlyIcon = headerIconMode === "readonly" || headerIconMode === "both";
      const shouldShowEditableIcon = headerIconMode === "editable" || headerIconMode === "both";

      if (shouldShowReadonlyIcon && column.editorType === "readonly") {
        return (
          <InBlock
            aria-label="閲覧のみ"
            className="text-muted-foreground text-[10px] leading-none flex items-center"
            title="この列は閲覧のみです"
          >
            <Lock aria-hidden="true" className="h-3 w-3" strokeWidth={2} />
          </InBlock>
        );
      }

      if (shouldShowEditableIcon && column.editorType !== "readonly") {
        return (
          <InBlock
            aria-label="編集可能"
            className="text-info-text text-[10px] leading-none flex items-center"
            title="この列は編集可能です"
          >
            <PencilLine aria-hidden="true" className="h-3 w-3" strokeWidth={2} />
          </InBlock>
        );
      }

      return null;
    },
    [headerIconMode],
  );

  const resolvedMaxHeight = maxHeight ?? "70vh";
  const rowHeightClass = ROW_HEIGHT_CLASS[rowHeight];

  const reorder = useTableReorder({ items, getKey, reorderable, sort, guardUnsaved });

  return (
    <Block
      // スクロールの箱の印: 戻る・進むの後に位置が戻る(src/lib/scrollRestore の SCROLL_RESTORE_ATTR、D157。lib の依存は足さず属性の名前で結ぶ)
      data-scroll-restore="table"
      className={cn("w-full max-w-full overflow-x-auto overflow-y-auto", className)}
      style={{ maxHeight: resolvedMaxHeight }}
      ref={scrollContainerRef}
    >
      <TableReorderProvider
        active={reorder.active}
        sortableIds={reorder.sortableIds}
        onDragEnd={reorder.handleDragEnd}
      >
      <Table variant="list" tableLayout={tableLayout}>
        <TableHeader>
          <TableRow disableHover>
            {reorder.enabled && <DragHandleHead />}
            {columns.map((column) => (
              <SortableTableHead
                key={column.field}
                sortKey={column.sortable ? column.field : undefined}
                sort={sort}
                onSortChange={onSortChange}
                style={column.width ? { width: column.width } : undefined}
                className={resolveColumnTextAlignClass(column.align)}
              >
                <Span inline>{renderColumnHeader(column.header, column.headerHelp)}</Span>
                {renderHeaderIcon(column)}
              </SortableTableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {keyedRows.map(({ row, rowKey }, displayIndex) => (
            <ReorderableRow
              key={rowKey}
              reorder={reorder}
              item={row}
              rowId={reorder.ids[displayIndex]}
              className={cn(
                "group",
                rowHeightClass,
                resolveRowClassName(rowClassName, row, { index: displayIndex }),
              )}
              disableHover={disableRowHover}
            >
              {columns.map((column) => (
                <EditableGridCell
                  key={`${String(rowKey)}-${column.field}`}
                  rowKey={rowKey}
                  row={row}
                  column={column}
                  fallbackPlaceholder={column.placeholder ?? emptyValueFallback}
                  cellPaddingX={column.paddingX ?? cellPaddingX}
                  cellPaddingY={column.paddingY ?? cellPaddingY}
                  highlightReadonly={highlightReadonlyCells}
                  onValidChange={(value) => {
                    saving.track(
                      onCellChange?.({
                        rowKey,
                        field: column.field,
                        value,
                        row,
                      }),
                    );
                  }}
                  onDraftChange={(drafting) => draftCells.set(`${String(rowKey)}-${column.field}`, drafting)}
                />
              ))}
            </ReorderableRow>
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

export * from "./types";
