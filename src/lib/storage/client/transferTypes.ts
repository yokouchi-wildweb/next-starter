// src/lib/storage/client/transferTypes.ts
//
// クライアントのアップロードの型と、アプリのルート（/api/me/storage/**・/api/storage/purposes/**）の応答の形。
// ルートの応答の形は domains/core/storageObject の storageObjectService（IssueResult / CommitResult）と揃える
// （lib は features に依存しないので、ここに wire の形として持つ）。

import { HttpError } from "@/lib/errors";

export type UploadProgress = {
  loaded: number;
  total: number;
  percent: number;
};

export type UploadTaskHandle = {
  cancel: () => void;
};

/** POST /api/me/storage/uploads の応答 */
export type IssueUploadResponse = {
  objectId: string;
  ref: string;
  transfer:
    | { kind: "put"; url: string; headers: Record<string, string> }
    | { kind: "gcsSession"; sessionUrl: string };
  expiresAt: string;
};

/** POST /api/me/storage/uploads/[id]/commit の応答 */
export type CommitUploadResponse = {
  ref: string;
  src: string | null;
  size: number;
  contentType: string;
};

/** GET /api/storage/purposes/[purpose] の応答（用途の方針）。image = 用途の縮小の指定（無ければ null = 縮めない） */
export type PurposePolicyResponse = {
  metadata: "strip" | "keep";
  image: { maxDimension: number; quality?: number } | null;
};

/** uploadToStorage の完了時に渡す値 */
export type UploadedFile = {
  ref: string;
  objectId: string;
  src: string | null;
};

export type StorageUploadErrorCode = "storage/canceled" | "storage/failed" | "storage/unsupported-image";

/**
 * アップロードの失敗。message は見せる文なので HttpError を継ぐ(素の Error の文は err が画面に出さない)。中止は code "storage/canceled"（旧クライアントの Firebase エラーコードと同じ文字列）。
 * "storage/unsupported-image" = strip の用途に、端末で開けない形式の画像（HEIC を開けないブラウザなど）を選んだ。発行の前に止める
 */
export class StorageUploadError extends HttpError {
  readonly code: StorageUploadErrorCode;

  constructor(code: StorageUploadErrorCode, message: string, options?: { cause?: unknown }) {
    super({ message, cause: options?.cause });
    this.name = "StorageUploadError";
    this.code = code;
  }
}

export function isStorageUploadCanceled(error: unknown): boolean {
  return (error as { code?: unknown })?.code === "storage/canceled";
}

export function isStorageUnsupportedImage(error: unknown): boolean {
  return (error as { code?: unknown })?.code === "storage/unsupported-image";
}
