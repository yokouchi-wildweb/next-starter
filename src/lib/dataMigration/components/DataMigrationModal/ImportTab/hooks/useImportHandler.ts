// src/lib/dataMigration/components/DataMigrationModal/ImportTab/hooks/useImportHandler.ts
// インポート処理のロジックフック

"use client";

import { useState, useCallback } from "react";
import axios from "axios";
import JSZip from "jszip";
import { createHttpError, err, isHttpError } from "@/lib/errors";
import { storageClient, uploadToStorage, type UploadedFile } from "@/lib/storage";
import { useUnsavedGuard } from "@/lib/unsavedGuard";
import { toCamelCase } from "@/lib/stringCase/index.mjs";
import { contentTypeFromFilename, mediaPurposeOf } from "../../../../media";
import { importUnsavedGuard } from "./importGuard";
import { buildImportFieldTypeInfo } from "./importFieldTypeInfo";
import { chunkNameOf, runImportSteps, sortImportSteps, type ImportStep } from "./importRun";
import type {
  ChunkResult,
  ImportResultData,
  ImportProgress,
  ManifestV1,
  ManifestV1_1,
  ExportField,
} from "../../types";

export type UseImportHandlerOptions = {
  /** ドメイン名 */
  domain: string;
  /**
   * 画像フィールド名の配列（ログ用。アップロード対象は ZIP の assets/<列>/ から決め、メディア列の判定はサーバーが行う）
   */
  imageFields: string[];
  /** フィールド情報 */
  fields: ExportField[];
  /** インポートで DB が変わったときのコールバック（途中で止まった場合も、入ったか入ったかもしれないチャンクがあれば呼ぶ。一覧の再取得用） */
  onImportSuccess?: () => void;
  /** 取り込み中のページの移動・再読み込みを未保存の守り(lib/unsavedGuard)で止めるか(既定 true) */
  guardUnsaved?: boolean;
};

export type UseImportHandlerReturn = {
  /** インポート中フラグ */
  isImporting: boolean;
  /** 進捗状態 */
  progress: ImportProgress | null;
  /** インポート結果 */
  result: ImportResultData | null;
  /** エラーメッセージ */
  error: string | null;
  /** インポート実行 */
  handleImport: (file: File) => Promise<void>;
  /** 結果をリセット */
  resetResult: () => void;
  /** エラーをクリア */
  clearError: () => void;
};

/** デバッグログ出力用のプレフィックス */
const LOG_PREFIX = "[Import]";

/** 1 ファイルを用途にアップロードする（uploadToStorage を Promise にしたもの） */
function uploadOne(file: Blob, purpose: string): Promise<UploadedFile> {
  return new Promise((resolve, reject) => {
    uploadToStorage(file, {
      purpose,
      // export した画像をそのまま戻す（端末で描き直さない。strip の用途ならサーバーが commit で描き直す）
      reencodeImage: false,
      onComplete: resolve,
      onError: reject,
    });
  });
}

/** 取り込みに使わなかったアップロードを取り消す（失敗しても未採用のファイルは掃除で消える） */
async function discardUploads(uploads: readonly UploadedFile[]): Promise<void> {
  await Promise.all(
    uploads.map((upload) =>
      storageClient.discard(upload.objectId).catch((error) => {
        console.error(`${LOG_PREFIX} 取り消しに失敗しました（未採用のファイルは掃除で消えます）: ${upload.ref}`, error);
      }),
    ),
  );
}

/**
 * 同梱ファイルを用途 `<ドメイン>.<列>` にアップロードし、`assets/<列>/<ファイル名>` → ref のマップを返す。
 * 1 件でも失敗したら、このチャンクで上げた分を取り消して throw する（黙って空にしない）
 */
async function uploadAssets(
  assets: Map<string, ArrayBuffer>,
  domain: string,
  onProgress?: (uploaded: number, total: number) => void
): Promise<{ refMap: Map<string, string>; uploads: UploadedFile[] }> {
  const refMap = new Map<string, string>();
  const uploads: UploadedFile[] = [];
  const entries = Array.from(assets.entries());
  const camelDomain = toCamelCase(domain);

  for (const [assetPath, buffer] of entries) {
    // フィールド名を取得（例: main_image/xxx.jpg → main_image）
    const fieldName = assetPath.split("/")[0] || "assets";
    const filename = assetPath.split("/").pop() || assetPath;
    try {
      const blob = new Blob([buffer], { type: contentTypeFromFilename(filename) });
      const uploaded = await uploadOne(blob, mediaPurposeOf(camelDomain, fieldName));
      uploads.push(uploaded);
      refMap.set(`assets/${assetPath}`, uploaded.ref);
      onProgress?.(uploads.length, entries.length);
    } catch (error) {
      console.error(`${LOG_PREFIX} 画像アップロード失敗: ${assetPath}`, error);
      await discardUploads(uploads);
      // 理由は見せる文を持つ失敗（HttpError）だけ添える（ブラウザの生の文は出さない）
      const reason = isHttpError(error) ? `（${error.message}）` : "";
      throw createHttpError({ message: `画像のアップロードに失敗しました: ${assetPath}${reason}`, cause: error });
    }
  }

  return { refMap, uploads };
}

/** manifest.json の中身を読む（JSON でなければ見せる文の失敗） */
function parseManifest(text: string): ManifestV1 | ManifestV1_1 {
  try {
    return JSON.parse(text);
  } catch (cause) {
    throw createHttpError({ message: "manifest.json を読めません", cause });
  }
}

/**
 * ZIP を開く。中のファイルを全部ほどいて CRC を確かめる（checkCRC32）ので、壊れた ZIP は 1 行も書く前に断れる。
 * 確かめないと、無圧縮の所の傷は誤った値のまま読めてしまう（時間とメモリの実測 = README「先に確かめる」）
 */
async function openZip(file: File): Promise<JSZip> {
  const arrayBuffer = await file.arrayBuffer();
  return JSZip.loadAsync(arrayBuffer, { checkCRC32: true }).catch((cause: unknown) => {
    throw createHttpError({ message: "ZIP ファイルを読めません（壊れているか、ZIP ではありません）", cause });
  });
}

/** ZIP の中のチャンクの置き場（v1.0 は chunk_001、v1.1 は <ドメイン>/chunk_001） */
function chunkPathOf(step: ImportStep, chunkIndex: number): string {
  const chunkName = chunkNameOf(chunkIndex);
  return step.chunkPrefix ? `${step.chunkPrefix}/${chunkName}` : chunkName;
}

/** 全チャンクに data.csv があるかを、送り始める前に確かめる（名前の傷と入れ忘れは CRC では分からない） */
function assertEveryCsv(zip: JSZip, steps: readonly ImportStep[]): void {
  for (const step of steps) {
    for (let chunkIndex = 0; chunkIndex < step.chunkCount; chunkIndex++) {
      const path = `${chunkPathOf(step, chunkIndex)}/data.csv`;
      if (!zip.file(path)) throw createHttpError({ message: `data.csv が見つかりません（${path}）` });
    }
  }
}

/** ZIP の中の 1 ファイルを読む（読めなければ、どのファイルかを添えた見せる文の失敗） */
async function readEntry<T extends "string" | "arraybuffer">(entry: JSZip.JSZipObject, type: T) {
  try {
    return await entry.async(type);
  } catch (cause) {
    throw createHttpError({ message: `ZIP の中のファイルを読めません（壊れています）: ${entry.name}`, cause });
  }
}

/**
 * 送信の失敗が「サーバーの返事が届かなかった」か。返事が無い（切断・時間切れ）か、5xx で import-chunk の文（message）が無い
 * （途中の中継が返した 502 / 504）。import-chunk が文を付けて断ったものは巻き戻っている
 */
function isAnswerLost(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false;
  if (!error.response) return true;
  const data = error.response.data as { message?: unknown } | null | undefined;
  return error.response.status >= 500 && typeof data?.message !== "string";
}

/**
 * CSVコンテンツ内の画像パス（assets/...）を実際のURLに置換
 */
function replaceAssetPathsInCsv(csvContent: string, urlMap: Map<string, string>): string {
  let result = csvContent;
  for (const [assetPath, url] of urlMap.entries()) {
    // CSVではカンマやダブルクォートでエスケープされている可能性があるため、
    // 単純な置換で対応
    result = result.split(assetPath).join(url);
  }
  return result;
}

/**
 * インポート処理のロジックフック
 */
export function useImportHandler({
  domain,
  imageFields,
  fields,
  onImportSuccess,
  guardUnsaved = true,
}: UseImportHandlerOptions): UseImportHandlerReturn {
  const [isImporting, setIsImporting] = useState(false);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [result, setResult] = useState<ImportResultData | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 取り込み中は移動・戻る進む・再読み込みに確認を出す(未保存の守り。理由 = 処理の途中)
  const guard = importUnsavedGuard({ isImporting, guardUnsaved });
  useUnsavedGuard(guard.when, { reason: guard.reason });

  /**
   * 1 チャンクを処理する（成功・失敗を ChunkResult で返す。投げない）
   */
  const processChunk = useCallback(
    async (zip: JSZip, step: ImportStep, chunkIndex: number, stepIndex: number, totalSteps: number | undefined): Promise<ChunkResult> => {
      const { name: domainName, type: domainType, chunkCount, chunkPrefix } = step;
      const chunkName = chunkNameOf(chunkIndex);
      const chunkPath = chunkPathOf(step, chunkIndex);
      // v1.0（単一ドメイン）は totalSteps を渡さない（進捗にドメインの番号を出さない）
      const isMultiDomain = totalSteps !== undefined;

      if (chunkIndex === 0) {
        console.log(
          `${LOG_PREFIX} 📦 ドメイン処理開始: ${domainName} ${isMultiDomain ? `[${stepIndex + 1}/${totalSteps}]` : ""}`,
          { type: domainType, chunkCount, chunkPrefix: chunkPrefix || "(root)" }
        );
      }

      setProgress({
        currentDomain: domainName,
        currentDomainIndex: isMultiDomain ? stepIndex + 1 : undefined,
        totalDomains: isMultiDomain ? totalSteps : undefined,
        currentChunk: chunkIndex + 1,
        totalChunks: chunkCount,
        currentChunkName: chunkName,
      });

      console.log(
        `${LOG_PREFIX}   📄 チャンク処理: ${chunkName} [${chunkIndex + 1}/${chunkCount}]`,
        { domain: domainName, path: chunkPath }
      );

      const fail = (error: string): ChunkResult => {
        console.error(`${LOG_PREFIX}   ❌ チャンク失敗: ${chunkName}`, { domain: domainName, error });
        return { chunkName, domain: domainName, success: false, recordCount: 0, error };
      };

      // CSV ファイルを取得
      const csvFile = zip.file(`${chunkPath}/data.csv`);
      if (!csvFile) {
        return fail(`data.csv が見つかりません（${chunkPath}/data.csv）`);
      }
      let csvContent: string;
      try {
        csvContent = await readEntry(csvFile, "string");
      } catch (error) {
        return fail(err(error, "ZIP の中のファイルを読めません"));
      }

      // 同梱ファイル（assets/<列>/…）を用途 `<ドメイン>.<列>` にアップロードし、CSV の値を ref に置き換える
      // （メイン以外のドメインも同じ。中間テーブルはメディア列を持たない）
      let uploads: UploadedFile[] = [];
      const assetsFolder = domainType === "junction" ? null : zip.folder(`${chunkPath}/assets`);
      if (assetsFolder) {
        const actualAssetFiles = assetsFolder.filter(() => true).filter((f) => !f.dir);

        if (actualAssetFiles.length > 0) {
          console.log(`${LOG_PREFIX}     🖼️ 画像をアップロード: ${actualAssetFiles.length} ファイル`, {
            path: `${chunkPath}/assets`,
          });

          try {
            // アセットを収集
            const assets = new Map<string, ArrayBuffer>();
            for (const assetFile of actualAssetFiles) {
              const assetPath = assetFile.name.replace(`${chunkPath}/assets/`, "");
              assets.set(assetPath, await readEntry(assetFile, "arraybuffer"));
            }

            const uploaded = await uploadAssets(assets, domainName, (done, total) => {
              console.log(`${LOG_PREFIX}       📤 アップロード進捗: ${done}/${total}`);
            });
            uploads = uploaded.uploads;
            // CSVの画像パスを ref に置換
            csvContent = replaceAssetPathsInCsv(csvContent, uploaded.refMap);
            console.log(`${LOG_PREFIX}     ✅ 画像アップロード完了、CSVを更新`);
          } catch (error) {
            return fail(err(error, "画像のアップロードに失敗しました"));
          }
        }
      }

      // FormData を作成（画像バイナリは含まない）
      const formData = new FormData();
      formData.append("domain", domainName);
      formData.append("chunkName", chunkName);
      formData.append("csvContent", csvContent);
      // 今回アップロードした ref（サーバーはこれをそのまま紐付ける。それ以外の ref・旧 URL は複製する）
      formData.append("uploadedRefs", JSON.stringify(uploads.map((upload) => upload.ref)));
      // メインドメインのみフィールド型情報を送る
      formData.append("fields", JSON.stringify(domainName === domain ? buildImportFieldTypeInfo(fields) : []));
      // ドメインタイプを送る
      formData.append("domainType", domainType);

      // チャンクを送信
      try {
        const response = await axios.post("/api/data-migration/import-chunk", formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });

        const data = response.data as { chunkName: string; recordCount: number };
        console.log(
          `${LOG_PREFIX}   ✅ チャンク成功: ${chunkName}`,
          { domain: domainName, recordCount: data.recordCount }
        );
        return { chunkName: data.chunkName, domain: domainName, success: true, recordCount: data.recordCount };
      } catch (error) {
        const errorDetails = axios.isAxiosError(error)
          ? {
              message: error.message,
              status: error.response?.status,
              statusText: error.response?.statusText,
              data: error.response?.data,
              headers: error.response?.headers,
            }
          : { raw: error };
        console.error(`${LOG_PREFIX}   📋 エラー詳細:`, errorDetails);
        // チャンクは巻き戻っているので、このチャンクで上げたファイルは使われない
        // （返事が届かず実は入っていた時は、使用中のファイルの取り消しをサーバーが断るので消えない）
        await discardUploads(uploads);
        const failed = fail(err(error, "チャンクの送信に失敗しました"));
        return isAnswerLost(error) ? { ...failed, maybeWritten: true } : failed;
      }
    },
    [domain, fields]
  );

  /**
   * インポート実行（先に ZIP 全体を確かめ、最初に失敗したチャンクで止める。止まっても、入ったか入ったかもしれないチャンクがあれば onImportSuccess を呼ぶ）
   */
  const handleImport = useCallback(
    async (file: File) => {
      setIsImporting(true);
      setError(null);
      setResult(null);
      setProgress(null);

      // インポート開始ログ
      console.log(`${LOG_PREFIX} 🚀 インポート開始`, {
        fileName: file.name,
        fileSize: `${(file.size / 1024).toFixed(2)} KB`,
        targetDomain: domain,
        imageFields,
        fieldCount: fields.length,
      });

      try {
        // ZIP をブラウザ上で開き、壊れていないかを確かめる
        const zip = await openZip(file);
        console.log(`${LOG_PREFIX} 📁 ZIP の確認完了`, {
          fileCount: Object.keys(zip.files).length,
        });

        // manifest.json を読み込み
        const manifestFile = zip.file("manifest.json");
        if (!manifestFile) {
          throw createHttpError({ message: "manifest.json が見つかりません" });
        }
        const manifestText = await manifestFile.async("string");
        const rawManifest = parseManifest(manifestText);
        console.log(`${LOG_PREFIX} 📋 マニフェスト読み込み完了`, rawManifest);

        let steps: ImportStep[];
        const isMultiDomain = rawManifest.version === "1.1";
        if (isMultiDomain) {
          // v1.1（複数ドメイン）
          const manifest = rawManifest as ManifestV1_1;
          if (manifest.mainDomain !== domain) {
            throw createHttpError({ message: `ドメインが一致しません: ${manifest.mainDomain} !== ${domain}` });
          }
          // インポート順序に従ってソート（related → main → hasMany → junction）
          steps = sortImportSteps(manifest.domains).map((d) => ({
            name: d.name,
            type: d.type,
            chunkCount: d.chunkCount,
            chunkPrefix: d.name,
          }));
        } else {
          // v1.0（単一ドメイン）
          const manifest = rawManifest as ManifestV1;
          if (manifest.domain !== domain) {
            throw createHttpError({ message: `ドメインが一致しません: ${manifest.domain} !== ${domain}` });
          }
          steps = [{ name: domain, type: "main", chunkCount: manifest.chunkCount, chunkPrefix: "" }];
        }
        console.log(`${LOG_PREFIX} 📋 処理順序`, steps.map((s) => `${s.name}(${s.type})`));

        assertEveryCsv(zip, steps);

        const outcome = await runImportSteps(steps, (step, chunkIndex, stepIndex) =>
          processChunk(zip, step, chunkIndex, stepIndex, isMultiDomain ? steps.length : undefined)
        );

        if (outcome.stoppedAt) {
          console.warn(`${LOG_PREFIX} ⛔ インポートを途中で止めました`, {
            stoppedAt: outcome.stoppedAt,
            committedRecords: outcome.totalRecords,
            notRunChunks: outcome.notRunChunks,
          });
        } else {
          console.log(`${LOG_PREFIX} 🎉 インポート完了`, {
            totalRecords: outcome.totalRecords,
            successfulChunks: outcome.successfulChunks,
            domainResults: outcome.domainResults,
          });
        }

        setResult({
          totalRecords: outcome.totalRecords,
          successfulChunks: outcome.successfulChunks,
          failedChunks: outcome.failedChunks,
          chunkResults: outcome.chunkResults,
          domainResults: isMultiDomain ? outcome.domainResults : undefined,
          isMultiDomain: isMultiDomain || undefined,
          stoppedAt: outcome.stoppedAt,
          notRunChunks: outcome.notRunChunks,
        });

        // DB が変わったとき（途中で止まった場合も、入ったか入ったかもしれないチャンクがあれば）一覧を読み直させる
        if ((outcome.successfulChunks > 0 || outcome.stoppedAt?.maybeWritten) && onImportSuccess) {
          onImportSuccess();
        }
      } catch (error) {
        console.error(`${LOG_PREFIX} ❌ インポート失敗:`, error);
        setError(err(error, "インポートに失敗しました"));
      } finally {
        setIsImporting(false);
        setProgress(null);
      }
    },
    [domain, imageFields, fields.length, onImportSuccess, processChunk]
  );

  const resetResult = useCallback(() => {
    setResult(null);
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    isImporting,
    progress,
    result,
    error,
    handleImport,
    resetResult,
    clearError,
  };
}
