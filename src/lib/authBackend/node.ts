// src/lib/authBackend/node.ts
// 入口 "./node": 口 auth の契約と、記憶の中の store(読み手はテストと道具だけ)

export { authContract } from "./contract";
export { createMemoryCredentialStore } from "./memoryStore";
