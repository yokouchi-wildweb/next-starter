// src/components/Input/AsyncOptionSource/index.ts
//
// 非同期選択肢ソースの共通エンジン + 共通リスト部品。
// 消費者: AsyncComboboxInput / AsyncMultiSelectInput / Overlays/AsyncPickerModal
// ポップオーバーの向き・高さ上限（popoverSide / usePickerPopoverSide）は MultiSelectInput / ComboboxInput も使う

export {
  useAsyncOptionSource,
  INITIAL_ASYNC_OPTION_FETCH_STATE,
} from "./useAsyncOptionSource";
export type {
  AsyncOptionSource,
  AsyncOptionCursorFn,
  AsyncOptionFetchState,
  AsyncOptionFetchStatus,
  AsyncOptionMode,
  UseAsyncOptionSourceOptions,
} from "./useAsyncOptionSource";
export type { AsyncSearchParams, AsyncSearchRankField, AsyncSearchRankSpec, AsyncSearchResult } from "./types";
export {
  useSelectedOptionNames,
  type SelectedOptionNames,
  type UseSelectedOptionNamesOptions,
} from "./useSelectedOptionNames";
export { useSelectionSnapshot } from "./useSelectionSnapshot";
export { AsyncOptionList } from "./AsyncOptionList";
export type { AsyncOptionListProps, AsyncOptionListSelectionMode, AsyncOptionRenderer } from "./AsyncOptionList";
export {
  AsyncOptionInitialState,
  AsyncOptionListFooter,
  isAsyncOptionInitialState,
} from "./AsyncOptionListStates";
export { PendingOptionLabel } from "./PendingOptionLabel";
export { SelectedNames, type SelectedNamesProps, type SelectedNamesState } from "./SelectedNames";
export {
  decidePopoverSide,
  PICKER_POPOVER_BODY_CLASS,
  POPOVER_SIDE_MARGIN,
} from "./popoverSide";
export type { DecidePopoverSideInput, PopoverVerticalSide } from "./popoverSide";
export { usePickerPopoverSide } from "./usePickerPopoverSide";
