// src/domains/core/auth/services/server/identity/firebasePasswordImport/write.ts
//
// Firebase のパスワードの持ち込みの書き込み。束で読んだ値は古くなっていることがあるので、取引の中で利用者の行の鍵を取ってから
// 持ち主・状態・削除・自前のパスワードを読み直し、同じ判断(./decide.ts)をやり直して書く。
// - 持たせる = ../ownCredential.ts(まとめて / 1 人)。在るパスワードは書き換えない
// - 前の値を替える = replacePasswordHash(判断した時の値のままの時だけ。ロックの列は変えない)。利用者の行の鍵を取らないログインの書き換えと
//   ぶつかったら書けないので、読み直して判断し直す
// - 厳しいメンテの凍結を抜けるのはこの取引だけ(取引の外側で開く: 凍結中に開いた取引は読み取り専用のまま)

import { lockUserRow } from "@/domains/core/user/services/server/finders/lockUserRow";
import type { DbTransaction } from "@/lib/crud/server";
import { allowFrozenWrites, db } from "@/lib/drizzle";

import { listAccountOwners, replacePasswordHash } from "../../connections/store";
import { giveOwnCredential, giveOwnCredentials, lockUserRows } from "../ownCredential";
import { decideAll, type FirebasePasswordAccount, type ImportDecision, type MakeHash } from "./decide";

/** 書けなかった時に読み直す回数(間に変わるのは本人のログインの書き換えの 1 回きり) */
const MAX_TRIES = 3;

function writing<T>(fn: (tx: DbTransaction) => Promise<T>): Promise<T> {
  return allowFrozenWrites("firebase-password-import", () => db.transaction((tx) => fn(tx as DbTransaction)));
}

export type ImportWriter = {
  moveBundle(accounts: readonly FirebasePasswordAccount[]): Promise<Map<string, ImportDecision>>;
  writeOne(account: FirebasePasswordAccount): Promise<ImportDecision>;
};

export function createImportWriter({ issuer, makeHash }: { issuer: string; makeHash: NonNullable<MakeHash> }): ImportWriter {
  const ownersOf = (accounts: readonly FirebasePasswordAccount[], tx: DbTransaction) =>
    listAccountOwners(
      issuer,
      accounts.map(({ uid }) => uid),
      tx,
    );

  return {
    async moveBundle(accounts) {
      return writing(async (tx) => {
        const before = await ownersOf(accounts, tx);
        await lockUserRows([...new Set(before.map(({ userId }) => userId))], tx);
        const decisions = decideAll(accounts, await ownersOf(accounts, tx), makeHash);
        const moving = [...decisions.values()].flatMap((decision) => (decision.kind === "move" ? [{ userId: decision.userId, hash: decision.hash }] : []));
        const given = await giveOwnCredentials(moving, tx);
        if (given.size !== moving.length) throw new Error("鍵を取った後に利用者の自前の資格が変わった");
        return decisions;
      });
    },

    async writeOne(account) {
      return writing(async (tx) => {
        const [owner] = await ownersOf([account], tx);
        if (owner) await lockUserRow(owner.userId, tx);
        for (let tries = 0; tries < MAX_TRIES; tries += 1) {
          const decision = decideAll([account], await ownersOf([account], tx), makeHash).get(account.uid) as ImportDecision;
          if (decision.kind === "move") {
            const { written } = await giveOwnCredential({ userId: decision.userId, hash: decision.hash, overwrite: false }, tx);
            if (written) return decision;
          } else if (decision.kind === "refresh") {
            const { identityId, readHash, hash } = decision;
            if (await replacePasswordHash(identityId, { verifiedHash: readHash, newHash: hash }, tx)) return decision;
          } else {
            return decision;
          }
        }
        throw new Error("読み直しても利用者の自前の資格が変わり続けた");
      });
    },
  };
}
