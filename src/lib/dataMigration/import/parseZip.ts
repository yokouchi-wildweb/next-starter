// src/lib/dataMigration/import/parseZip.ts
// NOTE: このファイルはレガシーインポート用（サーバー側全ZIP処理）
// v1.0 マニフェスト（単一ドメイン）のみをサポート

import "server-only";
import AdmZip from "adm-zip";
import type { ExportManifestV1 } from "../export";

export type ParsedChunk = {
  chunkName: string;
  csvContent: string;
  assets: Map<string, Buffer>; // path -> buffer (e.g., "main_image/uuid.jpg" -> Buffer)
};

export type ParseZipResult = {
  success: true;
  manifest: ExportManifestV1;
  chunks: ParsedChunk[];
};

export type ParseZipError = {
  success: false;
  error: string;
  code: "INVALID_ZIP" | "MISSING_MANIFEST" | "INVALID_MANIFEST" | "DOMAIN_MISMATCH" | "NO_CHUNKS" | "UNSUPPORTED_VERSION";
};

const DAMAGED_ZIP: ParseZipError = {
  success: false,
  error: "ZIP ファイルを読めません（壊れているか、ZIP ではありません）",
  code: "INVALID_ZIP",
};

/**
 * マニフェストを検証（v1.0 形式のみ）
 */
function validateManifestV1(data: unknown): data is ExportManifestV1 {
  if (typeof data !== "object" || data === null) return false;
  const obj = data as Record<string, unknown>;
  return (
    obj.version === "1.0" &&
    typeof obj.domain === "string" &&
    typeof obj.exportedAt === "string" &&
    typeof obj.totalRecords === "number" &&
    typeof obj.chunkCount === "number" &&
    Array.isArray(obj.fields)
  );
}

/** 全チャンクの data.csv と同梱ファイルを読む（読めないファイルがあれば adm-zip の失敗を投げる） */
function readChunks(zip: AdmZip, chunkFolders: ReadonlySet<string>): ParsedChunk[] {
  const entries = zip.getEntries();
  // フォルダの番号の順に読む
  const sortedChunks = Array.from(chunkFolders).sort();
  const chunks: ParsedChunk[] = [];

  for (const chunkName of sortedChunks) {
    // data.csv を読み込み
    const csvEntry = zip.getEntry(`${chunkName}/data.csv`);
    if (!csvEntry) {
      console.warn(`[Import] ${chunkName}/data.csv not found, skipping chunk`);
      continue;
    }

    const csvContent = csvEntry.getData().toString("utf-8");

    // assets を読み込み
    const assets = new Map<string, Buffer>();
    const assetPrefix = `${chunkName}/assets/`;

    for (const entry of entries) {
      if (entry.entryName.startsWith(assetPrefix) && !entry.isDirectory) {
        // assets/ 以降のパスをキーにする (e.g., "main_image/uuid.jpg")
        const relativePath = entry.entryName.slice(assetPrefix.length);
        if (relativePath) {
          assets.set(relativePath, entry.getData());
        }
      }
    }

    chunks.push({
      chunkName,
      csvContent,
      assets,
    });
  }

  return chunks;
}

/**
 * ZIP ファイルを解析
 */
export function parseZip(
  zipBuffer: Buffer,
  expectedDomain: string
): ParseZipResult | ParseZipError {
  let zip: AdmZip;

  try {
    zip = new AdmZip(zipBuffer);
    // adm-zip は目録を最初に使う時に読む。途中で切れた ZIP をここで見つけるために、先に読ませる
    zip.getEntries();
  } catch (error) {
    console.error("[Import] ZIP を開けません:", error);
    return DAMAGED_ZIP;
  }

  // manifest.json を読み込み
  const manifestEntry = zip.getEntry("manifest.json");
  if (!manifestEntry) {
    return {
      success: false,
      error: "manifest.json が見つかりません",
      code: "MISSING_MANIFEST",
    };
  }

  let manifest: ExportManifestV1;
  try {
    const manifestContent = manifestEntry.getData().toString("utf-8");
    const parsed = JSON.parse(manifestContent);

    // v1.1 形式の場合はエラー（Phase 3 で対応予定）
    if (parsed.version === "1.1") {
      return {
        success: false,
        error: "関連を含む ZIP（v1.1）はこの経路では取り込めません。管理画面の取り込みを使ってください",
        code: "UNSUPPORTED_VERSION",
      };
    }

    if (!validateManifestV1(parsed)) {
      return {
        success: false,
        error: "manifest.json の内容が正しくありません",
        code: "INVALID_MANIFEST",
      };
    }
    manifest = parsed;
  } catch {
    return {
      success: false,
      error: "manifest.json を読めません",
      code: "INVALID_MANIFEST",
    };
  }

  // ドメイン検証
  if (manifest.domain !== expectedDomain) {
    return {
      success: false,
      error: `ドメインが一致しません: ${manifest.domain} !== ${expectedDomain}`,
      code: "DOMAIN_MISMATCH",
    };
  }

  // チャンクフォルダを列挙
  const entries = zip.getEntries();
  const chunkFolders = new Set<string>();

  for (const entry of entries) {
    const match = entry.entryName.match(/^(chunk_\d{3})\//);
    if (match) {
      chunkFolders.add(match[1]);
    }
  }

  if (chunkFolders.size === 0) {
    return {
      success: false,
      error: "ZIP にチャンクのフォルダー（chunk_001 など）がありません",
      code: "NO_CHUNKS",
    };
  }

  let chunks: ParsedChunk[];
  try {
    chunks = readChunks(zip, chunkFolders);
  } catch (error) {
    // 中のファイルが壊れている（CRC の不一致・展開できない）。全部読んでから書くので、まだ 1 行も書いていない
    console.error("[Import] ZIP の中のファイルを読めません:", error);
    return DAMAGED_ZIP;
  }

  return {
    success: true,
    manifest,
    chunks,
  };
}
