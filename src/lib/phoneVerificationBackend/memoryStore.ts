// src/lib/phoneVerificationBackend/memoryStore.ts
// 記憶の中の PhoneCodeStore(テスト用)。takeTry と use は途中で待たないので、本物の 1 文の書き込みと同じく同時の呼び出しが割り込まない

import type { PhoneCodeRecord, PhoneCodeStore } from "./adapter";

export type MemoryPhoneCodeStore = PhoneCodeStore & {
  /** 今の行の写し(書いた順) */
  rows(): PhoneCodeRecord[];
};

export function createMemoryPhoneCodeStore(digest: (value: string) => string = (value) => `digest(${value})`): MemoryPhoneCodeStore {
  const records = new Map<string, PhoneCodeRecord>();
  const live = (id: string, now: Date) => {
    const record = records.get(id);
    return record && !record.endedAt && record.expiresAt > now ? record : null;
  };
  return {
    digest,
    async create(record) {
      records.set(record.id, { ...record, endedAt: null });
    },
    async find(id) {
      const record = records.get(id);
      return record ? { ...record } : null;
    },
    async takeTry(id, now) {
      const record = live(id, now);
      if (!record || record.triesLeft <= 0) return null;
      record.triesLeft -= 1;
      return record.triesLeft;
    },
    async use(id, now) {
      const record = live(id, now);
      if (!record) return false;
      record.endedAt = now;
      return true;
    },
    async end(id, now) {
      const record = records.get(id);
      if (record && !record.endedAt) record.endedAt = now;
    },
    async endOlder({ userId, createdAt }, now) {
      for (const record of records.values()) {
        if (record.userId === userId && record.createdAt < createdAt && !record.endedAt) record.endedAt = now;
      }
    },
    rows: () => [...records.values()].map((record) => ({ ...record })),
  };
}
