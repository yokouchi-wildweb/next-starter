// src/domains/core/user/constants/provider.ts
// 古い列 users.provider_type の enum user_provider_type の値(D121: 先端が 02-9 の形で列を持つ間だけ)。
// 書き手は無く、読むのは auth の切り替えの埋め戻し・確かめだけ。値と順は DB の enum と同じ(変えると fork の db:push が enum を作り直す)

export const USER_PROVIDER_TYPES = [
  "email",
  "local",
  "google.com",
  "yahoo.com",
  "github",
  "apple",
  "microsoft",
  "facebook.com",
  "twitter.com",
  "line",
  "oidc",
  "saml",
  "custom",
] as const;
