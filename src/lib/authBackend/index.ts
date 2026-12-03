// src/lib/authBackend/index.ts
// 入口 ".": 外部ログインの結び目の作り手だけ(生成物 src/wiring/authBackend.ts が読む)。口の使い口は ./server・./client

export { wireConnectionProviders } from "./connectionProviders/registry";
export type { ConnectionProviderRegistry } from "./connectionProviders/registry";
