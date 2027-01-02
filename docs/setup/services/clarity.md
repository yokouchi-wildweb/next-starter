# Microsoft Clarity(画面の録画)

## 仕組み

- 利用者の画面と操作を録画して Microsoft へ送る。解析の入口の区分 `recording` に属する(全体の説明は [googleTag](googleTag.md))
- ID を入れただけでは録画しない。`src/config/lib/webTracking.config.ts` の `recording` を `"consent"` か `"always"` にした時だけ動く
- アクセス数だけなら要らない

## 持ち帰る値

- `NEXT_PUBLIC_MICROSOFT_CLARITY_ID` — プロジェクトの ID(how: console)・秘密でない(secret: false)

## 手順

画面の名前は 2027-01 時点の理解(要確認)。

1. [Clarity](https://clarity.microsoft.com/) でプロジェクトを作る。プロジェクトの ID を `NEXT_PUBLIC_MICROSOFT_CLARITY_ID` に入れる(貼り付け用の script は使わない)
2. **必須、区分 `recording` を開ける前に**: Settings → Masking の URL の引数を伏せる所(URL parameter masking、画面では要確認)に、`t`・`token`・`code` と、アプリの `secretParams` に自分で足した名前を全部足す([公式の説明](https://learn.microsoft.com/en-us/clarity/clarity-masking))
   - 大文字と小文字は区別される。50 個まで。設定の後に開いたページから効く
   - アプリの側でも同じ名前を伏せるが、本物の Clarity の script で効くかは未確認。片方だけに頼らない
3. 同じ画面で、個人の情報が出る所の伏せ方を決める
4. `src/config/lib/webTracking.config.ts` の `recording` を開ける。プライバシーの方針に録画の事を書くかは人が決める

## 人にしかできない場面

- login: Clarity のアカウントのログインとプロジェクトの作成
- consent: 利用の規約への同意
- 録画をするか、同意を求めるかの判断

## 確かめ方

- ブラウザの開発の道具の通信の記録に `clarity.ms/tag` の読み込みが出る(区分を閉じていれば出ない)
- Clarity の管理画面に録画が出る(数分遅れる)

## 落とし穴

- 鍵の載った画面(`?t=`・`?token=`・`?code=`)では録画を始めず、動いていれば止める。その画面が録画に無いか短いのは正しい
- アプリの中の移動でその画面へ入ると、止める前に Clarity が URL を 2 回送る。値は伏せられる(`*na*`)が、手順 2 をしていないと守りが 1 つになる
- 別の引数の値の中に入った鍵(`?next=/x?t=…`)は伏せられない。そういう URL へアプリの中で移る画面を作ったら、外側の引数の名前(`next`)を `secretParams` と手順 2 の両方に足す
- 画面に置いたリンクの行き先は録画の中身として送られる。鍵を含む URL へのリンクを画面に置かない(アプリの側の伏せはリンクの行き先に効かない。手順 2 の伏せが効くかは未確認)
- EEA・英国・スイスの利用者は、Clarity の側も同意の印を求める。この実装は Clarity の同意の命令を送らない
