# scripts/operations/setup

## Overview

- 外部サービスの準備の道具。`pnpm ops setup env` = env ファイルを作り手元で作れる秘密を埋める、`pnpm ops setup status` = セットアップ定義ごとに何が足りないかを見る(読むだけ)
- セットアップ定義 = `src/lib/setup` の増設点 `setupServices` の項目(サービス 1 つに 1 つ、`<持ち主>/plugs/setupServices/<名前>.ts`)。手順のページは `docs/setup/services/<名前>.md`([docs/setup/README.md](../../../docs/setup/README.md))
- どちらも値を画面に出さない(名前と状態だけ)

## Usage

```bash
pnpm ops setup env [ファイル名]   # 引数なし = .env.development と .env.production。在れば上書きせず、足りない秘密の鍵だけ足す
pnpm ops setup status [--json]    # セットアップ定義ごと・env ファイルごとに 済 / 足りない(足りない名前)/ 使わない
```

- 立ち上げ・上流の取り込みの後: `env` を打ってから `status` で残りを見る。足りないセットアップ定義は行の末尾のページの手順で埋め、もう一度 `status`
- セットアップ定義の並びは after の順(先に済ませるセットアップ定義が上)

## API

### env

- `.env.example` を写し、段階の印 `APP_ENV` をファイル名から書く(`.env.production*` → production、`.env.staging*` → staging、ほか → development)
- 手元で作る秘密(`lib.env.ts` の `GENERATED_SECRETS`、ファイルごとに別の乱数 32 バイト): `AUTH_JWT_SECRET`(base64)・`ENCRYPTION_KEY`(hex 64 文字)・`MESSAGING_UNSUBSCRIBE_SECRET`(base64url)・`CRON_SECRET`(base64url)
- `APP_BASE_URL` は development のファイルだけ空なら `http://localhost:3000` を入れる(本番は人が書く)
- 既にあるファイル: 上書きしない。秘密の鍵のうち無いか空の物だけ足す(値の入った鍵・ほかの行は触らない)

### status

- 読む物: セットアップ定義(生成器と同じ探し方 `planExtensions` とセットアップ定義の読み手 `readSetupService`、`scripts/structure/extensions/`)・`backend-selection.json`・機能の開閉(`@/featureGate/node` の規則の `enabled()`)・`.env.development` と `.env.production`(無いファイル = どの名前も入っていない)
- セットアップ定義が出るか(どれか 1 つで出る):
  - `need.always`
  - `need.backend` の `"<口>.<実装>"` が `backend-selection.json` の選んだ実装
  - `need.feature` の機能が開いている
- ファイルごとの状態(入っている = 値が空でない):
  - 出るセットアップ定義: env が全部入っている = 済、欠け = 足りない(欠けた名前)
  - 出ないセットアップ定義: 使わない
  - need が空のセットアップ定義(任意。外部ログインなど): どれも無い = 使わない、全部 = 済、一部 = 足りない
- 出力: セットアップ定義ごとに `<名前>  <題>  (after: … / 人: …)  <手順のページ>` と、ファイルごとの 1 行
- `--json`: `[{ name, title, guide, after, humanOnly, need: "always" | "matched" | "unmatched" | "optional", files: { "<ファイル>": { state: "done" | "missing" | "unused", missing: [名前] } } }]`
- 終了コード: いつも 0(読むだけ)。読めないセットアップ定義は標準エラーに警告を出して飛ばす(`pnpm check extensions` が同じ物を止める)

## Internals

- `lib.status.ts` = 判定と出力の純関数。値は受け取らず、ファイルごとに「名前に値が入っているか」だけを受ける
- env ファイルの読み方は `scripts/workflow/backend-selection/lib.mjs` の `parseEnvFile`(`#` の行・`export`・引用符を読む)

## Verification

- `pnpm test scripts/operations/setup`(`env.test.ts` = 段階の印・上書きしない・足りない秘密だけ足す・ファイルごとに別の値、`status.test.ts` = 出る・出ない・任意・一部の欠け・after の順・値を出さない)

## Related

- `src/lib/setup/README.md` — セットアップ定義の型と増設点
- `docs/setup/README.md` — セットアップ定義ごとの手順のページの一覧
- `scripts/workflow/backend-selection/README.md` — 選ぶ実装の表(`status` の `need.backend` が照らす先)
