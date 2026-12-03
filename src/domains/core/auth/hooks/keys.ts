// src/domains/core/auth/hooks/keys.ts
// auth ドメインの SWR のキー(core/client.md swr_keys: キーはこの 1 つのファイルに置く)

/** 本人の資格の要約(useCredentialSummary) */
export const CREDENTIAL_SUMMARY_KEY = "auth/credentials/me";

/** 本登録フォームの値(登録の券、useSignupRegistrationForm) */
export const SIGNUP_TICKET_KEY = "auth/signup/ticket";

/** 本人のつないでいる外部のアカウント(useMyConnections) */
export const MY_CONNECTIONS_KEY = "auth/connections/me";
