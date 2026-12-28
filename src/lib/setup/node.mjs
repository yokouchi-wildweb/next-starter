// src/lib/setup/node.mjs
// 入口 "./node": Next の外の道具(scripts の検査・pnpm ops setup status)が読む、セットアップ定義の区分の語彙(正は ./categories.mjs)。
// 素の node で読めるよう JS だけ。scripts からは相対(../src/lib/setup/node.mjs)、Next の外の .ts からは @/lib/setup/node.mjs
export { SETUP_CATEGORIES, SETUP_CATEGORY_IDS } from "./categories.mjs";
