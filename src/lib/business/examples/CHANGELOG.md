# 事業の素性の例の値の変更履歴

`examples/business.ts` を変えたら 1 行足す(新しい物が上)。fork は自分の `src/business/business.ts` に取り入れるかを決める(例を直接は編集しない)。

- 2026-12-28: company.name・description・descriptionShort を固有名詞のない例の文言にした(株式会社サンプル・サービスの説明文（未設定）・サービスの短い説明（未設定）)
- 2026-11-08: htmlLang と seo(defaultOgImage・ogImageSize・locale・twitterHandle)を足した(今までの src/config/seo.config.ts の値)
- 2026-11-08: 作成。今までの `src/config/business.config.ts` の値を写した(social は消した、法務だけが読む値は legal へ移すまで古い置き場に残る)
