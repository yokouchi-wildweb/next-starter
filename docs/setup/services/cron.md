# 定期処理の呼び出しの秘密(CRON_SECRET)

セットアップ定義 `cron`(`src/lib/cron/plugs/setupServices/cron.ts`、常に出る)の手順。定期処理の API(`/api/cron/<名前>`)を呼べる者を絞る秘密を env に置く。

## 仕組み

- 定期処理は 1 本ごとに `src/app/api/cron/<名前>/`(task.ts + route.ts)。Vercel Cron が `vercel.json` の `crons` に従って呼ぶ(`pnpm generate cron` が書く)
- Vercel Cron は呼ぶ時に `Authorization: Bearer ${CRON_SECRET}` を自動で付ける。route は `verifyCronRequest`(`src/lib/cron/auth.ts`)で照らす:
  - 段が development: 確かめずに通す(手元の動作確認用)
  - それ以外(本番・preview・staging): ヘッダが `Bearer <CRON_SECRET>` と一致する時だけ通す
  - `CRON_SECRET` が空: 拒む(401、fail-closed)
- Vercel 以外で動かす時は、スケジューラから `pnpm task --due` を毎分呼ぶ。API を通らないので `CRON_SECRET` は要らない(DB などの env は要る)
- 上流の定期処理(送り箱の配達・期限の削除・メッセージの送信など)はこの秘密が無いと本番で 1 本も動かない

## 持ち帰る値

- `CRON_SECRET` — 手元で作る(how: generated)・秘密(secret: true)

## 手順

1. `pnpm ops setup env` を打つ。`.env.development` と `.env.production` に、ファイルごとに別の乱数(32 バイトの base64url)を書く
   - 既にファイルがあれば上書きしない。この鍵が無いか空の時だけ足す(前に作った env ファイルにも、打てば足りない鍵が入る)
   - 作った値は画面に出さない
2. 本番: Vercel なら何もしない。次の `pnpm live` が `.env.production` の値を Vercel の本番に足す(既に Vercel にある値は変えない)。Vercel 以外のホスティングでは、その環境変数に同じ値を置く
   - preview でも cron を動かすなら、preview には `pnpm ops vercel env-add CRON_SECRET preview` で置く(デプロイは足さない)
3. 次のデプロイから効く(置いただけでは今動いているデプロイは変わらない)
4. `vercel.json` の `crons` を生成してコミットする: `pnpm generate cron -- --plan hobby` か `--plan pro`(プランを省けば repo.json の `vercel.plan`。新しい fork は `/settle` が済ませる)

## 人にしかできない場面

なし(Vercel への初回ログインはホスティング側の手順)

## 確かめ方

- デプロイの後、Vercel の Cron Jobs の画面にタスクごとの行が出て、そこからの手動実行が成功する(画面の文言は 要確認)
- ヘッダ無しで本番の `/api/cron/<名前>` を開くと 401 になる(秘密が効いている)
- `pnpm ops setup status` の `cron` の行が 済(手元の env ファイル)、`pnpm ops vercel env-ls production` に `CRON_SECRET` の名前が出る(どちらも値は出ない)

## 落とし穴

- `.env.production` が無いか空のまま公開しても画面には何も出ない: 定期処理が全部 401 で黙って止まる(送り箱が配達されない、期限の行が消えない)。本番のログの `[cron] CRON_SECRET が未設定のためリクエストを拒否します` で気づける
- 手元(development)では確かめを飛ばすので、手元で動いても本番で通る保証にならない
- Vercel Hobby の cron は 1 日 1 回まで。より細かい式はデプロイで失敗する(`--plan hobby` は 1 日 1 回に寄せて生成する。困るなら Pro)
- 値を変えたら次のデプロイまで新旧が食い違う。入れ替えは環境変数を変えてすぐデプロイし直す
