// src/domains/core/auth/services/server/identity/firebasePasswordImport/index.ts
//
// Firebase のパスワードの持ち込み(pnpm task auth:firebase-password-import の中身)。選択表は読まない: どの認証を選んでいても同じに動く。
// Firebase は呼び手が渡す一覧(読むだけ)と鍵だけを使う。監査の行とメールは 1 人ごとには出さない(実行の記録 task_runs が残る)

import { FirebaseScryptKeysError, makeFirebaseScryptHash, type FirebaseScryptKeys } from "@/lib/passwordHash/server";

import { listAccountOwners, listBroughtCredentials } from "../../connections/store";
import type { MakeHash } from "./decide";
import { runPasswordImport, type ImportDeps, type ImportOutcome } from "./run";
import { createImportWriter } from "./write";

export { NOT_MOVED_REASONS, type NotMovedReason } from "./decide";
export { countsAddUp, type ImportCounts, type ImportOutcome, type ImportStep, type NotMovedPeople, type ReasonCounts } from "./run";

/** 鍵で保存の値を作る関数。崩れた塩・ハッシュは null、鍵の誤りは投げる */
function hashMakerOf(keys: FirebaseScryptKeys): NonNullable<MakeHash> {
  return (source) => {
    try {
      return makeFirebaseScryptHash(source, keys);
    } catch (error) {
      if (error instanceof FirebaseScryptKeysError) throw error;
      return null;
    }
  };
}

export type FirebasePasswordImportInput = Pick<ImportDeps, "listPage" | "logFailure" | "onNotMoved"> & {
  /** このプロジェクトのアカウントの発行元(lib authBackend の firebaseAccountIssuer) */
  issuer: string;
  /** プロジェクトの鍵。null = 無い(試し走りだけ) */
  keys: FirebaseScryptKeys | null;
  /** false の時だけ書く */
  dryRun: boolean;
};

export async function importFirebasePasswords({ issuer, keys, dryRun, listPage, logFailure, onNotMoved }: FirebasePasswordImportInput): Promise<ImportOutcome> {
  if (!dryRun && !keys) throw new Error("鍵が無いまま書けません");
  const makeHash = keys ? hashMakerOf(keys) : null;
  const notWriting = (): never => {
    throw new Error("試し走りは書きません");
  };
  const writer = makeHash && !dryRun ? createImportWriter({ issuer, makeHash }) : { moveBundle: notWriting, writeOne: notWriting };
  return runPasswordImport({
    dryRun,
    makeHash,
    listPage,
    logFailure,
    onNotMoved,
    readOwners: (uids) => listAccountOwners(issuer, uids),
    listBrought: (page) => listBroughtCredentials(issuer, page),
    ...writer,
  });
}
