// src/lib/formSuite/AppForm.tsx

"use client";

import * as React from "react";
import type {
  FieldValues,
  FieldErrors,
  SubmitErrorHandler,
  SubmitHandler,
  UseFormReturn,
} from "react-hook-form";
import { FormProvider } from "react-hook-form";

import { Stack } from "@/components/Layout/Stack";
import type { SpacingValue } from "@/lib/spacing";
import { useShelfUnsavedSource } from "@/components/Navigation/NavigationPort";
import type { MediaState, MediaHandleEntry } from "./FieldRenderer/types";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/cn";
import { AutoSaveContext, useAutoSave, type AutoSaveOptions } from "./AutoSave";
import { createSubmitLock, type SubmitLock } from "./submitLock";
import { BACKGROUND_FAILURE_MESSAGE, hasBackgroundFailure } from "./backgroundFailure";

/**
 * 送信ボタン付近のエラー表示モード
 * - 'none': 表示しない
 * - 'toast': トーストでサマリー表示
 * - 'summary': インラインでサマリー表示
 * - 'detailed': インラインで詳細表示
 */
export type SubmitErrorDisplay = "none" | "toast" | "summary" | "detailed";

// エラー表示用のContext
type AppFormErrorContextValue = {
  /** エラー表示モード */
  displayMode: SubmitErrorDisplay;
  /** フォームのエラー状態 */
  errors: FieldErrors;
  /** エラーがあるか */
  hasErrors: boolean;
};

const AppFormErrorContext = React.createContext<AppFormErrorContextValue | null>(null);

/**
 * AppForm内でエラー状態を取得するためのフック
 * Button コンポーネントから使用
 */
export function useAppFormError() {
  return React.useContext(AppFormErrorContext);
}

// MediaState管理用のContext
type AppFormMediaContextValue = {
  /** FieldRenderer用: MediaState全体を設定（後方互換性のため残存） */
  setMediaState: (state: MediaState | null) => void;
  /** 個別メディアフィールド用: ハンドルを登録 */
  registerMediaHandle: (name: string, entry: MediaHandleEntry) => void;
  /** 個別メディアフィールド用: ハンドルを解除 */
  unregisterMediaHandle: (name: string) => void;
  /** メディアアップロード中かどうか */
  isMediaUploading: boolean;
};

const AppFormMediaContext = React.createContext<AppFormMediaContextValue | null>(null);

/**
 * AppForm内でMediaStateを設定するためのフック
 * ConfiguredMediaField, ControlledMediaField, FieldRenderer から使用
 */
export function useAppFormMedia() {
  const context = React.useContext(AppFormMediaContext);
  return context;
}

type AllowEnterWhen = (event: React.KeyboardEvent<HTMLFormElement>) => boolean;

export type AppFormProps<TFieldValues extends FieldValues = FieldValues> = {
  methods: UseFormReturn<TFieldValues>;
  onSubmit: SubmitHandler<TFieldValues>;
  onSubmitError?: SubmitErrorHandler<TFieldValues>;
  preventSubmitOnEnter?: boolean;
  allowEnterSelectors?: string[];
  allowEnterWhen?: AllowEnterWhen;
  pending?: boolean;
  disableWhilePending?: boolean;
  /** フィールドの間の余白(段の名前 / 幅別、既定 lg = 24px) */
  fieldSpace?: SpacingValue;
  children: React.ReactNode;
  /**
   * メディアアップロード状態（外部から渡す場合）
   * 通常は内部で自動管理されるため不要
   */
  mediaState?: MediaState | null;
  /**
   * メディアアップロード状態の変更コールバック
   * FieldRendererのonMediaStateChangeに渡す用（通常は不要、内部で自動連携）
   */
  onMediaStateChange?: (state: MediaState | null) => void;
  /**
   * メディアの自動コミットを無効化するかどうか
   * デフォルト: false（自動コミット有効）
   */
  disableAutoCommitMedia?: boolean;
  /**
   * 送信ボタン付近のエラー表示モード
   * - false: 表示しない
   * - 'summary': 「入力内容にエラーがあります」（デフォルト）
   * - 'detailed': 各フィールドのエラーを列挙
   * @default 'summary'
   */
  submitErrorDisplay?: SubmitErrorDisplay;
  /**
   * 自動保存オプション
   * 指定しない場合は従来型の保存モード（明示的なsubmitボタンクリック時のみ保存）
   *
   * @example
   * ```tsx
   * <AppForm
   *   methods={methods}
   *   onSubmit={handleSubmit}
   *   autoSave={{
   *     enabled: true,
   *     onSave: async (data) => await updateItem(id, data),
   *     debounceMs: 500,
   *   }}
   * >
   * ```
   */
  autoSave?: AutoSaveOptions<TFieldValues>;
  /**
   * 編集済み(formState.isDirty)の間、ページを離れる前に確認する(既定 true。送信が済めば外し、次の入力でまた守る)。
   * 守りの中身はアプリの結線が棚の Navigation の口へ入れる(src/lib/unsavedGuard)。false で切る
   * @default true
   */
  guardUnsaved?: boolean;
} & Omit<React.FormHTMLAttributes<HTMLFormElement>, "onSubmit" | "autoSave">;

const AppFormComponent = <TFieldValues extends FieldValues>(
  {
    methods,
    onSubmit,
    onSubmitError,
    preventSubmitOnEnter = true,
    allowEnterSelectors = [],
    allowEnterWhen,
    pending = false,
    disableWhilePending = true,
    fieldSpace = "lg",
    children,
    className,
    onKeyDown,
    mediaState: externalMediaState,
    onMediaStateChange,
    disableAutoCommitMedia = false,
    submitErrorDisplay = "summary",
    autoSave,
    guardUnsaved = true,
    ...formProps
  }: AppFormProps<TFieldValues>,
  ref: React.ForwardedRef<HTMLFormElement>,
) => {
  const { handleSubmit, formState } = methods;
  const isSubmitting = formState.isSubmitting;
  const { errors } = formState;
  const { showToast } = useToast();

  // 自動保存
  const { contextValue: autoSaveContextValue, isSaving } = useAutoSave({
    methods,
    options: autoSave,
  });

  // rootエラー以外のフィールドエラーがあるか判定
  const hasFieldErrors = Object.keys(errors).some((key) => key !== "root");

  // 前回のsubmitCount（送信回数）を追跡してトースト表示タイミングを制御
  const prevSubmitCountRef = React.useRef(formState.submitCount);

  // toastモードの場合、送信時にエラーがあればトーストを表示
  React.useEffect(() => {
    if (submitErrorDisplay !== "toast") return;
    if (formState.submitCount === prevSubmitCountRef.current) return;

    prevSubmitCountRef.current = formState.submitCount;

    if (hasFieldErrors) {
      showToast("入力内容にエラーがあります", "error");
    }
  }, [submitErrorDisplay, formState.submitCount, hasFieldErrors, showToast]);

  // 個別メディアフィールドのハンドル管理
  // 描画で使う値(アップロード中・失敗のまま)は state の Map から作る(描画中に ref を読まない)。
  // 送信の後のコミットは await の後の最新の登録を読むため、同じ中身を ref にも持つ(書くのは登録の callback だけ)
  const mediaHandlesRef = React.useRef<Map<string, MediaHandleEntry>>(new Map());
  const [mediaHandles, setMediaHandles] = React.useState<ReadonlyMap<string, MediaHandleEntry>>(() => new Map());

  const registerMediaHandle = React.useCallback((name: string, entry: MediaHandleEntry) => {
    mediaHandlesRef.current.set(name, entry);
    setMediaHandles(new Map(mediaHandlesRef.current));
  }, []);

  const unregisterMediaHandle = React.useCallback((name: string) => {
    if (!mediaHandlesRef.current.delete(name)) return;
    setMediaHandles(new Map(mediaHandlesRef.current));
  }, []);

  // FieldRenderer用: MediaState全体を管理（後方互換性）
  const [fieldRendererMediaState, setFieldRendererMediaState] = React.useState<MediaState | null>(null);
  const handleMediaStateChange = React.useCallback(
    (state: MediaState | null) => {
      setFieldRendererMediaState(state);
      onMediaStateChange?.(state);
    },
    [onMediaStateChange],
  );

  // 外部から渡された mediaState を優先
  const effectiveFieldRendererState = externalMediaState ?? fieldRendererMediaState;

  // 個別登録されたメディアのアップロード状態を計算
  const individualMediaUploading = React.useMemo(
    () => Array.from(mediaHandles.values()).some((entry) => entry.isUploading),
    [mediaHandles],
  );

  // 裏の処理(アップロード)が失敗したままの欄。やり直す・取り消すまで送信を止める(欄は無効にしない。やり直せなくなるため)
  const hasFailedBackground = React.useMemo(
    () => hasBackgroundFailure([effectiveFieldRendererState, ...mediaHandles.values()]),
    [effectiveFieldRendererState, mediaHandles],
  );

  // メディアアップロード中はフォームを無効化（両方を考慮）
  const isMediaUploading = (effectiveFieldRendererState?.isUploading ?? false) || individualMediaUploading;
  // NOTE: isSavingは含めない（自動保存中も編集を継続できるようにする）
  // autoSave有効時は、isSaving中のpendingも除外（同じtriggerを使うためisMutatingがtrueになるが、編集は継続させる）
  const effectivePending = isSaving ? false : pending;
  const isBusy = effectivePending || isSubmitting || isMediaUploading;

  // 未保存の編集の守り: 編集済みの間は守る。送信の直前に同期に外し(onSubmit の中の移動を聞かない)、失敗すれば戻す。
  // 成功の後は次の入力まで外したまま(react-hook-form は送信が済んでも isDirty を戻さない)
  const unsavedSource = useShelfUnsavedSource();
  const [releasedAfterSubmit, setReleasedAfterSubmit] = React.useState(false);
  const isDirty = formState.isDirty;
  React.useEffect(() => {
    unsavedSource.set(guardUnsaved && isDirty && !releasedAfterSubmit);
  }, [unsavedSource, guardUnsaved, isDirty, releasedAfterSubmit]);
  React.useEffect(() => {
    if (!releasedAfterSubmit) return;
    const subscription = methods.watch(() => setReleasedAfterSubmit(false));
    return () => subscription.unsubscribe();
  }, [methods, releasedAfterSubmit]);

  // 送信成功時にメディアをコミット。onSubmit かコミットのどちらが失敗しても守りを戻して投げる(失敗 = throw の約束)。
  // 守りを外したままにするのは両方が済んだ後だけ
  const handleSubmitWithMediaCommit: SubmitHandler<TFieldValues> = React.useCallback(
    async (data, event) => {
      unsavedSource.set(false);
      try {
        await onSubmit(data, event);

        if (!disableAutoCommitMedia) {
          // FieldRenderer経由のメディアをコミット
          if (effectiveFieldRendererState) {
            await effectiveFieldRendererState.commitAll();
          }

          // 個別登録されたメディアをコミット(onSubmit の await の後の最新の登録)
          const individualEntries = Array.from(mediaHandlesRef.current.values());
          if (individualEntries.length > 0) {
            await Promise.all(individualEntries.map((entry) => entry.commit()));
          }
        }
      } catch (error) {
        unsavedSource.set(guardUnsaved && methods.formState.isDirty);
        throw error;
      }
      setReleasedAfterSubmit(true);
    },
    [onSubmit, disableAutoCommitMedia, effectiveFieldRendererState, unsavedSource, guardUnsaved, methods],
  );

  // 二重送信ロック: isSubmitting / pending は次の描画まで効かないため、同じフレームの 2 回目を同期に捨てる。
  // 検証 → onSubmit → メディアのコミットが終わるまで持ち、成功 / 失敗のどちらでも外す（submitLock.ts）
  // 部品ごとに 1 つ(初回の描画で作り、以後は同じ物。描画中に ref を読まないよう state の初期値で持つ)
  const [submitLock] = React.useState<SubmitLock>(createSubmitLock);

  // 送信の口。handleSubmit(react-hook-form)は送信の時に組み立てる(描画中に呼ぶと、ref を読む handler を描画で渡すことになる)。
  // ロックの状態は submitLock の中にあるので、包むのが毎回でも 2 回目の送信は捨てられる
  const handleFormSubmit = React.useCallback(
    (event?: React.BaseSyntheticEvent) => {
      // 失敗したままの欄があれば送らない(古い値で黙って保存しない)
      if (hasFailedBackground) {
        event?.preventDefault();
        showToast(BACKGROUND_FAILURE_MESSAGE, "error");
        return Promise.resolve();
      }
      return submitLock.wrap(handleSubmit(handleSubmitWithMediaCommit, onSubmitError))(event);
    },
    [submitLock, handleSubmit, handleSubmitWithMediaCommit, onSubmitError, hasFailedBackground, showToast],
  );

  // DOM の送信の口: 失敗はここで受け止め、AppForm の外へ未処理の reject として漏らさない。
  // 報告は投げた側(onSubmit の toast)の役目なので、ここでは何も出さない。await する呼び手(submitLock の Promise・
  // onSubmit の中の customSubmit など)には失敗がそのまま届く
  const handleDomSubmit = React.useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      handleFormSubmit(event).catch(() => {});
    },
    [handleFormSubmit],
  );

  const handleKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLFormElement>) => {
      onKeyDown?.(event);

      // Enter送信抑止を無効化した場合や既に他の処理でキャンセルされた場合は何もしない
      if (!preventSubmitOnEnter || event.defaultPrevented || event.key !== "Enter") {
        return;
      }

      // IME変換確定中のEnterは送信抑止しない
      if ((event as unknown as { isComposing?: boolean }).isComposing) {
        return;
      }

      const target = event.target as HTMLElement | null;

      // 対象要素が取得できない場合は処理しない
      if (!target) {
        return;
      }

      // textareaでは改行目的のEnter入力を許可する
      if (target.tagName === "TEXTAREA") {
        return;
      }

      // ボタン上でのEnterは既存のボタン動作に委ねる
      if (target.tagName === "BUTTON") {
        return;
      }

      // contenteditable要素は自由入力領域として扱いEnterを許可する
      if (target.getAttribute("contenteditable") === "true") {
        return;
      }

      // input要素の場合はtype属性ごとに判定を分岐する
      if (target instanceof HTMLInputElement) {
        const type = target.type.toLowerCase();

        // submit / buttonタイプのinputではデフォルト動作を優先する
        if (type === "submit" || type === "button") {
          return;
        }
      }

      const role = target.getAttribute("role");

      // ARIAロールでtextboxやcomboboxが指定されている場合はEnterを許可する
      if (role && ["textbox", "combobox"].includes(role)) {
        return;
      }

      // data-allow-enter属性が付与されている祖先要素内ではEnter送信を許可する
      if (target.closest("[data-allow-enter]")) {
        return;
      }

      // allowEnterSelectorsで指定された要素内ではEnter送信を許可する
      if (allowEnterSelectors.some((selector) => target.closest(selector))) {
        return;
      }

      // allowEnterWhenのコールバックがtrueを返した場合はEnter送信を許可する
      if (allowEnterWhen?.(event)) {
        return;
      }

      event.preventDefault();
    },
    [allowEnterSelectors, allowEnterWhen, onKeyDown, preventSubmitOnEnter],
  );

  // Context用の値
  const mediaContextValue = React.useMemo<AppFormMediaContextValue>(
    () => ({
      setMediaState: handleMediaStateChange,
      registerMediaHandle,
      unregisterMediaHandle,
      isMediaUploading,
    }),
    [handleMediaStateChange, registerMediaHandle, unregisterMediaHandle, isMediaUploading],
  );

  // エラー表示用Context
  const errorContextValue = React.useMemo<AppFormErrorContextValue>(
    () => ({
      displayMode: submitErrorDisplay,
      errors,
      hasErrors: hasFieldErrors,
    }),
    [submitErrorDisplay, errors, hasFieldErrors],
  );

  return (
    <FormProvider {...methods}>
      <AutoSaveContext.Provider value={autoSaveContextValue}>
        <AppFormErrorContext.Provider value={errorContextValue}>
          <AppFormMediaContext.Provider value={mediaContextValue}>
            <form
              ref={ref}
              // ページの script が動く前の送信はブラウザの素の送信。method が無いと GET になり、打った値が URL に出る。
              // dialog は素の <dialog> の外では何もしない(画面も URL もそのまま)。post にしない: 本番のビルドは素の POST に外枠の無い HTML を返し、画面が真っ白になる
              method="dialog"
              className={cn(className, isSaving && "cursor-progress")}
              data-submitting={isBusy ? "true" : "false"}
              data-saving={isSaving ? "true" : "false"}
              aria-busy={isBusy || isSaving}
              onSubmit={handleDomSubmit}
              onKeyDown={handleKeyDown}
              {...formProps}
            >
              <fieldset
                disabled={disableWhilePending ? isBusy : undefined}
                className="contents"
              >
                <Stack gap={fieldSpace}>{children}</Stack>
              </fieldset>
            </form>
          </AppFormMediaContext.Provider>
        </AppFormErrorContext.Provider>
      </AutoSaveContext.Provider>
    </FormProvider>
  );
};

export const AppForm = React.forwardRef(AppFormComponent) as <
  TFieldValues extends FieldValues,
>(
  props: AppFormProps<TFieldValues> & { ref?: React.Ref<HTMLFormElement> },
) => React.ReactElement;
