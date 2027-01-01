"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { GripVerticalIcon, ImagePlusIcon, XIcon } from "lucide-react";
import { uuidv7 } from "uuidv7";

import { Button } from "@/components/Button/Button";
import { Input } from "@/components/Input/Input";
import { Block } from "@/components/Layout/Block";
import { Flex } from "@/components/Layout/Flex";
import { Stack } from "@/components/Layout/Stack";
import { Para } from "@/components/TextBlocks/Para";
import { Span } from "@/components/TextBlocks/Span";
import { PseudoButton } from "@/components/Button/PseudoButton";
import { cn } from "@/lib/cn";
import { useUnsavedGuard } from "@/lib/unsavedGuard";
import {
  isStorageUploadCanceled,
  pickerAcceptFor,
  shrinkImageForPurpose,
  uploadToStorage,
  usePurposeMetadata,
  type UploadProgress,
} from "@/lib/storage";

import { MediaPreview } from "./MediaPreview";
import { MediaThumbGrid } from "./MediaThumbGrid";
import type { FileValidationError, FileValidationRule } from "../types";
import { validateFile } from "../utils";
import { uploadUnsavedGuard } from "../hooks/uploadGuard";
import { hasFailedUpload } from "./uploadFailure";

/**
 * 複数枚アップローダ用の追加バリデーション
 * minItems / maxItems は zod スキーマと UI 側の二重防衛
 */
export type MediaUploaderMultiValidationRule = FileValidationRule & {
  /** 最小件数 */
  minItems?: number;
  /** 最大件数（既定 10） */
  maxItems?: number;
};

export type MediaUploaderMultiProps = {
  /** ファイルの用途 ID（`<domain>.<field>`。src/registry/storagePurposeRegistry.ts の登録名） */
  purpose: string;
  /** 送る前にブラウザで画像を描き直すか（既定 false。通信量を減らす任意の前処理。位置情報の除去の保証はサーバー） */
  reencodeImage?: boolean;
  /** 値（storage ref、または移行前の旧 URL）の配列。プレビュー（MediaPreview）が ref を表示用 URL にする */
  initialUrls?: string[] | null;
  onUrlsChange?: (urls: string[]) => void;
  onUploadingChange?: (isUploading: boolean) => void;
  /**
   * 失敗した枠の有無が変わったら呼ぶ（失敗の枠がある = true。その枠を外すと false）。
   * 利用者が自分で中止した枠は失敗に数えない。フォームはこれで送信を止める（AppForm）
   */
  onUploadFailedChange?: (failed: boolean) => void;
  /** アップロード完了直後の URL を pending upload に登録するためのフック */
  onRegisterPendingUpload?: (url: string | null) => void;
  /** 削除確定時の URL を pending delete に登録するためのフック */
  onRegisterPendingDelete?: (url: string | null) => void;
  validationRule?: MediaUploaderMultiValidationRule;
  onValidationError?: (error: FileValidationError) => void;
  /**
   * 選んだファイルをサイズの検査の前に整える呼び出し側の処理（任意。1 ファイルずつ）。
   * その後に用途の宣言の画像の縮小（shrinkImageForPurpose、用途に image があるときだけ）を必ずかける。
   * 投げたら元のファイルのまま（失敗に数えない。枠を error にするのはアップロードの失敗だけ）
   */
  prepareFile?: (file: File) => Promise<File>;
  accept?: string;
  helperText?: string;
  /** 並び替え可否（既定 true） */
  reorderable?: boolean;
  /** 全体無効化 */
  disabled?: boolean;
  /** 追加スロットのラベル */
  dropLabel?: string;
  /** 削除ボタンのラベル */
  clearButtonLabel?: string;
  /** 送信中(アップロード中)のページの移動・再読み込みを未保存の守り(lib/unsavedGuard、理由 = 処理の途中)で止めるか(既定 true) */
  guardUnsaved?: boolean;
};

/** 既定の最大件数 */
const DEFAULT_MAX_ITEMS = 10;

/** 各スロットの内部ステート */
type SlotState =
  | { kind: "uploaded"; id: string; url: string }
  | { kind: "uploading"; id: string; file: File; progress: UploadProgress | null; cancel: () => void; objectUrl: string }
  | { kind: "error"; id: string; file: File; message: string; objectUrl: string; canceled: boolean };

// URL 配列の比較用キー（URL に含まれない制御文字で連結）
const toUrlsKey = (urls: readonly string[]): string => urls.join("\u0001");

const slotIsUploading = (slot: SlotState): slot is Extract<SlotState, { kind: "uploading" }> =>
  slot.kind === "uploading";

export const MediaUploaderMulti = ({
  purpose,
  reencodeImage,
  initialUrls,
  onUrlsChange,
  onUploadingChange,
  onUploadFailedChange,
  onRegisterPendingUpload,
  onRegisterPendingDelete,
  validationRule,
  onValidationError,
  prepareFile,
  accept,
  helperText,
  reorderable = true,
  disabled = false,
  dropLabel = "クリックまたはドラッグ＆ドロップで追加",
  clearButtonLabel = "削除",
  guardUnsaved = true,
}: MediaUploaderMultiProps) => {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  // 用途の方針（サーバーから。分かるまでは accept を狭めない）。strip なら accept の image/* を受け付ける画像の型に狭める
  const metadata = usePurposeMetadata(purpose);
  // 初めの行の id は位置で決める: 最初の描画で乱数を作ると、公開の画面のビルドの時に先に作る HTML が壊れる(src/lib/screens/README.md の「Cache Components とこのリポ」)
  const [slots, setSlots] = useState<SlotState[]>(() =>
    (initialUrls ?? []).map((url, index) => ({ kind: "uploaded", id: `initial-${index}`, url })),
  );
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const maxItems = validationRule?.maxItems ?? DEFAULT_MAX_ITEMS;

  // initialUrls の変更で外側からの再同期に追随する（フォーム再初期化等）
  // 内容で比較し、同内容なら何もしない（onUrlsChange → field 更新 → initialUrls 再供給のループで ID が振り直される事故を防ぐ）
  // useEffect + setState は react-hooks/set-state-in-effect に反するため、前回値と比較して render 中に setState する
  const initialKey = initialUrls ? toUrlsKey(initialUrls) : null;
  const [syncedInitialKey, setSyncedInitialKey] = useState<string | null>(initialKey);
  if (initialUrls && initialKey !== syncedInitialKey) {
    setSyncedInitialKey(initialKey);
    const prevUploaded = slots
      .filter((s): s is Extract<SlotState, { kind: "uploaded" }> => s.kind === "uploaded")
      .map((s) => s.url);
    if (toUrlsKey(prevUploaded) !== initialKey) {
      const uploadingOrError = slots.filter((s) => s.kind !== "uploaded");
      const uploaded: SlotState[] = initialUrls.map((url) => ({ kind: "uploaded", id: uuidv7(), url }));
      setSlots([...uploaded, ...uploadingOrError]);
    }
  }

  const uploadedUrls = useMemo(
    () => slots.filter((s): s is Extract<SlotState, { kind: "uploaded" }> => s.kind === "uploaded").map((s) => s.url),
    [slots],
  );

  // 確定済 URL 配列が利用者の操作で変わったら通知
  // 初期値（mount 時）と外からの再同期で入った値は通知しない（mount 時に通知すると AutoSave が保存を走らせるため）
  // 外からの値は、同期キーが変わった直後の 1 回だけ通知済みとして取り込む（initialUrls が固定のままの利用で、並べ替えて元に戻した操作は通知する）
  const lastNotifiedRef = useRef<string>(initialKey ?? "");
  const absorbedInitialKeyRef = useRef<string | null>(initialKey);
  useEffect(() => {
    const key = toUrlsKey(uploadedUrls);
    if (syncedInitialKey !== absorbedInitialKeyRef.current) {
      absorbedInitialKeyRef.current = syncedInitialKey;
      if (key === syncedInitialKey) {
        lastNotifiedRef.current = key;
        return;
      }
    }
    if (key === lastNotifiedRef.current) return;
    lastNotifiedRef.current = key;
    onUrlsChange?.(uploadedUrls);
  }, [uploadedUrls, onUrlsChange, syncedInitialKey]);

  // アップロード中の有無を通知
  const isUploading = useMemo(() => slots.some(slotIsUploading), [slots]);
  // 送信中は移動・戻る進む・再読み込みに確認を出す(フォームの中でも元が 1 つ増えるだけ。確認は 1 回)
  const guard = uploadUnsavedGuard({ uploading: isUploading, guardUnsaved });
  useUnsavedGuard(guard.when, { reason: guard.reason });
  const lastUploadingRef = useRef<boolean>(false);
  useEffect(() => {
    if (lastUploadingRef.current === isUploading) return;
    lastUploadingRef.current = isUploading;
    onUploadingChange?.(isUploading);
  }, [isUploading, onUploadingChange]);

  // 失敗した枠の有無を通知（中止した枠は数えない）
  const hasFailed = useMemo(() => hasFailedUpload(slots), [slots]);
  const lastFailedRef = useRef<boolean>(false);
  useEffect(() => {
    if (lastFailedRef.current === hasFailed) return;
    lastFailedRef.current = hasFailed;
    onUploadFailedChange?.(hasFailed);
  }, [hasFailed, onUploadFailedChange]);

  // unmount 時、生成中の objectURL を解放
  useEffect(() => {
    return () => {
      setSlots((prev) => {
        prev.forEach((s) => {
          if (s.kind !== "uploaded") {
            try {
              URL.revokeObjectURL(s.objectUrl);
            } catch {
              // noop
            }
          }
        });
        return prev;
      });
    };
  }, []);

  const beginUpload = useCallback(
    (file: File, slotId: string) => {
      const handle = uploadToStorage(file, {
        purpose,
        reencodeImage,
        onProgress: (p) => {
          setSlots((prev) =>
            prev.map((s) =>
              s.id === slotId && s.kind === "uploading" ? { ...s, progress: p } : s,
            ),
          );
        },
        onComplete: ({ ref: url }) => {
          setSlots((prev) => {
            const target = prev.find((s) => s.id === slotId);
            if (target && target.kind !== "uploaded") {
              try {
                URL.revokeObjectURL(target.objectUrl);
              } catch {
                // noop
              }
            }
            return prev.map((s) =>
              s.id === slotId ? { kind: "uploaded", id: slotId, url } : s,
            );
          });
          onRegisterPendingUpload?.(url);
        },
        onError: (err) => {
          setSlots((prev) =>
            prev.map((s) => {
              if (s.id !== slotId) return s;
              if (s.kind !== "uploading") return s;
              const canceled = isStorageUploadCanceled(err);
              const message = canceled ? "アップロードをキャンセルしました。" : err.message;
              return { kind: "error", id: slotId, file: s.file, message, objectUrl: s.objectUrl, canceled };
            }),
          );
        },
      });

      setSlots((prev) =>
        prev.map((s) => (s.id === slotId && s.kind === "uploading" ? { ...s, cancel: () => handle.cancel() } : s)),
      );
    },
    [purpose, reencodeImage, onRegisterPendingUpload],
  );

  // 整えている途中のファイル数（件数の上限に数える。整える間に重ねて選ばれても上限を超えない）
  const preparingRef = useRef(0);
  const [preparingCount, setPreparingCount] = useState(0);
  const slotsLengthRef = useRef(slots.length);
  useEffect(() => {
    slotsLengthRef.current = slots.length;
  }, [slots.length]);

  // サイズの検査の前: 呼び出し側の整え（任意）→ 用途の宣言の画像の縮小（失敗は元のまま）
  const prepareOne = useCallback(
    async (file: File) => {
      let target = file;
      if (prepareFile) {
        try {
          target = await prepareFile(file);
        } catch (prepareError) {
          console.warn("[mediaUploaderMulti] prepareFile が失敗したため、元のファイルのまま扱います", prepareError);
        }
      }
      return shrinkImageForPurpose(target, purpose);
    },
    [prepareFile, purpose],
  );

  const enqueueFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;

      // 件数上限チェック（既存スロット + 整え中 + 新規分）
      const remaining = Math.max(0, maxItems - slotsLengthRef.current - preparingRef.current);
      const accepted = files.slice(0, remaining);
      const rejectedByCount = files.slice(remaining);

      if (rejectedByCount.length > 0) {
        onValidationError?.({
          type: "size",
          message: `登録可能な件数の上限（${maxItems}件）を超えました。`,
          maxSizeBytes: 0,
        });
      }
      if (accepted.length === 0) return;

      preparingRef.current += accepted.length;
      setPreparingCount(preparingRef.current);
      let prepared: File[];
      try {
        prepared = await Promise.all(accepted.map(prepareOne));
      } finally {
        preparingRef.current -= accepted.length;
        setPreparingCount(preparingRef.current);
      }

      // バリデーションを通過したファイルだけスロット追加
      const validSlots: Array<Extract<SlotState, { kind: "uploading" }>> = [];
      for (const file of prepared) {
        if (validationRule) {
          const error = validateFile(file, validationRule);
          if (error) {
            onValidationError?.(error);
            continue;
          }
        }
        const id = uuidv7();
        const objectUrl = URL.createObjectURL(file);
        validSlots.push({
          kind: "uploading",
          id,
          file,
          progress: null,
          cancel: () => undefined,
          objectUrl,
        });
      }

      if (validSlots.length === 0) return;
      slotsLengthRef.current += validSlots.length;
      setSlots((prev) => [...prev, ...validSlots]);
      validSlots.forEach((s) => beginUpload(s.file, s.id));
    },
    [beginUpload, maxItems, onValidationError, prepareOne, validationRule],
  );

  const handleInputChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const list = event.target.files;
      if (!list || list.length === 0) return;
      const files = Array.from(list);
      void enqueueFiles(files);
      // 同じファイルを再選択できるように input をリセット
      event.target.value = "";
    },
    [enqueueFiles],
  );

  const handleRemove = useCallback(
    (slotId: string) => {
      setSlots((prev) => {
        const target = prev.find((s) => s.id === slotId);
        if (!target) return prev;
        if (target.kind === "uploading") {
          try {
            target.cancel();
          } catch {
            // noop
          }
          try {
            URL.revokeObjectURL(target.objectUrl);
          } catch {
            // noop
          }
        } else if (target.kind === "error") {
          try {
            URL.revokeObjectURL(target.objectUrl);
          } catch {
            // noop
          }
        } else if (target.kind === "uploaded") {
          onRegisterPendingDelete?.(target.url);
        }
        return prev.filter((s) => s.id !== slotId);
      });
    },
    [onRegisterPendingDelete],
  );

  const handleReorder = useCallback((newIds: string[]) => {
    setSlots((prev) => {
      const map = new Map(prev.map((s) => [s.id, s]));
      const reordered: SlotState[] = [];
      for (const id of newIds) {
        const slot = map.get(id);
        if (slot) reordered.push(slot);
      }
      // map に残っている（newIds に含まれなかった）スロットがあれば末尾へ
      for (const slot of prev) {
        if (!newIds.includes(slot.id)) reordered.push(slot);
      }
      return reordered;
    });
  }, []);

  const handleDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      if (disabled) return;
      event.preventDefault();
      setIsDraggingFile(false);
      const files = Array.from(event.dataTransfer.files ?? []);
      if (files.length === 0) return;
      void enqueueFiles(files);
    },
    [disabled, enqueueFiles],
  );

  const handleDragOver = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      if (disabled) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      setIsDraggingFile(true);
    },
    [disabled],
  );

  const handleDragLeave = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      if (disabled) return;
      event.preventDefault();
      if (event.currentTarget.contains(event.relatedTarget as Node)) return;
      setIsDraggingFile(false);
    },
    [disabled],
  );

  const handleAddKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      inputRef.current?.click();
    }
  }, []);

  const reachedMax = slots.length + preparingCount >= maxItems;

  const trailingSlot =
    !reachedMax && !disabled ? (
      <Flex
        direction="column"
        align="center"
        justify="center"
        gap="2xs"
        role="button"
        tabIndex={0}
        aria-label={dropLabel}
        onKeyDown={handleAddKeyDown}
        onClick={() => inputRef.current?.click()}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        className={cn(
          "h-full w-full cursor-pointer rounded border-2 border-dashed p-2 text-xs transition-colors",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          isDraggingFile ? "border-primary bg-primary/5" : "border-border bg-background hover:border-primary/70 hover:bg-muted/40",
        )}
      >
        <ImagePlusIcon className="size-6 text-muted-foreground" aria-hidden />
        <Span size="inherit" weight="inherit" tone="muted" align="center">{dropLabel}</Span>
      </Flex>
    ) : null;

  return (
    <Stack gap="xs">
      <MediaThumbGrid
        items={slots}
        reorderable={reorderable}
        disabled={disabled}
        onReorder={handleReorder}
        trailing={trailingSlot}
        renderItem={(slot, { dragHandleListeners, isDragging }) => (
          <ThumbCell
            slot={slot}
            disabled={disabled}
            reorderable={reorderable}
            dragHandleListeners={dragHandleListeners}
            isDragging={isDragging}
            clearButtonLabel={clearButtonLabel}
            onRemove={handleRemove}
          />
        )}
      />
      <Flex align="center" justify="between" className="text-xs text-muted-foreground">
        <Span inline>
          {slots.length} / {maxItems}
          {preparingCount > 0 ? <Span inline role="status"> 画像を準備中…</Span> : null}
        </Span>
        {helperText ? <Span inline align="right">{helperText}</Span> : null}
      </Flex>
      <Input
        ref={inputRef}
        id={inputId}
        type="file"
        multiple
        accept={pickerAcceptFor(accept, metadata ?? "keep")}
        hidden
        disabled={disabled}
        onChange={handleInputChange}
      />
    </Stack>
  );
};

type ThumbCellProps = {
  slot: SlotState;
  disabled: boolean;
  reorderable: boolean;
  dragHandleListeners?: import("@dnd-kit/core/dist/hooks/utilities").SyntheticListenerMap;
  isDragging: boolean;
  clearButtonLabel: string;
  onRemove: (slotId: string) => void;
};

const ThumbCell = ({
  slot,
  disabled,
  reorderable,
  dragHandleListeners,
  isDragging,
  clearButtonLabel,
  onRemove,
}: ThumbCellProps) => {
  const previewSrc =
    slot.kind === "uploaded" ? slot.url : slot.objectUrl;
  const previewFile = slot.kind === "uploaded" ? null : slot.file;

  return (
    <Flex
      align="center"
      justify="center"
      className={cn(
        "relative h-full w-full overflow-hidden rounded border bg-muted",
        isDragging && "ring-2 ring-primary",
      )}
    >
      <MediaPreview
        file={previewFile}
        src={previewSrc}
        className="h-full w-full"
        imageProps={{ fit: "cover" }}
        videoProps={{ fit: "cover", controls: false }}
      />
      {/* アップロード進捗オーバーレイ */}
      {slot.kind === "uploading" ? (
        <Flex direction="column" align="center" justify="center" gap="2xs" className="absolute inset-0 bg-background/70 px-2 text-center">
          <Para tone="muted" size="xs">
            {slot.progress?.percent ?? 0}%
          </Para>
          <Block className="h-1 w-full overflow-hidden rounded bg-muted">
            <Block
              className="h-full bg-primary"
              style={{ width: `${slot.progress?.percent ?? 0}%`, transition: "width 120ms linear" }}
            />
          </Block>
          <PseudoButton
            type="button"
            variant="ghost"
            size="sm"
            className="text-[10px] text-muted-foreground"
            onClick={(event: MouseEvent<HTMLButtonElement>) => {
              event.preventDefault();
              event.stopPropagation();
              onRemove(slot.id);
            }}
          >
            キャンセル
          </PseudoButton>
        </Flex>
      ) : null}
      {/* エラー表示 */}
      {slot.kind === "error" ? (
        <Flex direction="column" align="center" justify="center" gap="2xs" className="absolute inset-0 bg-destructive/80 px-2 text-center text-[10px] text-destructive-foreground">
          <Span size="inherit" weight="inherit" className="line-clamp-3">{slot.message}</Span>
        </Flex>
      ) : null}
      {/* 並び替えハンドル */}
      {reorderable && !disabled && slot.kind !== "uploading" ? (
        <Button
          type="button"
          variant="none"
          size="none"
          propagateClick
          aria-label="並び替え"
          {...dragHandleListeners}
          className="absolute left-1 top-1 z-10 flex size-6 cursor-grab items-center justify-center rounded bg-background/80 text-muted-foreground hover:text-foreground active:cursor-grabbing"
          onClick={(event: MouseEvent<HTMLButtonElement>) => {
            // ドラッグ開始のみで onClick は抑制
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          <GripVerticalIcon className="size-4" aria-hidden />
        </Button>
      ) : null}
      {/* 削除ボタン */}
      {!disabled ? (
        <Button
          type="button"
          variant="destructive"
          size="icon"
          className="absolute right-1 top-1 z-10 size-6"
          onClick={(event: MouseEvent<HTMLButtonElement>) => {
            event.preventDefault();
            event.stopPropagation();
            onRemove(slot.id);
          }}
        >
          <XIcon className="size-3" />
          <Span srOnly>{clearButtonLabel}</Span>
        </Button>
      ) : null}
    </Flex>
  );
};

