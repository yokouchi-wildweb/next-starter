// src/domains/core/auth/services/server/identity/backfill/rawTimestamp.ts
// 生の SQL(db.execute)で読んだ timestamp の値を drizzle の timestamp の列へ渡せる形にする。
// postgres-js の db.execute は timestamp を文字列で返す(drizzle の列の型変換を通らない)。そのまま drizzle の timestamp の列へ渡すと
// 列が toISOString を呼んで落ちる('value.toISOString is not a function'。boardgame-site / oripa-do の写しの切り替えで当たった)

/** 生の SQL の timestamp の値 → Date(null・undefined は null。読めない文字列は投げる: 壊れた値を黙って null にしない) */
export function rawTimestamp(value: Date | string | null | undefined): Date | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`timestamp の値が読めない: ${value}`);
  return date;
}
