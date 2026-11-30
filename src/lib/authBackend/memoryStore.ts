// src/lib/authBackend/memoryStore.ts
// 記憶の中の自前の資格の store(契約テストと fake 用。アプリは使わない)

import type { LocalCredentialRecord, LocalCredentialStore } from "./adapter";

export function createMemoryCredentialStore(): LocalCredentialStore & { records: Map<string, LocalCredentialRecord> } {
  const records = new Map<string, LocalCredentialRecord>();
  let next = 1;
  return {
    records,
    async findByEmail(email) {
      return [...records.values()].find((r) => r.email === email) ?? null;
    },
    async findById(accountId) {
      return records.get(accountId) ?? null;
    },
    async create(record) {
      const accountId = `local-${next++}`;
      records.set(accountId, { ...record, accountId });
      return { accountId };
    },
    async update(accountId, patch) {
      const current = records.get(accountId);
      if (current) records.set(accountId, { ...current, ...patch });
    },
    async delete(accountId) {
      records.delete(accountId);
    },
  };
}
