// src/domains/core/auth/constants/loginEntries.ts

import { OAUTH_PROVIDER_IDS } from "@/domains/core/user/constants";

/**
 * Firebase の OAuth の入口の名前(設定 loginEntries に書ける。同じ名前の connectionProviders の項目があれば項目が勝つ)と、その providerType。
 * 読み手はログインの入口の読み手 listLoginEntries と画面の部品 LoginEntries。Firebase の OAuth の入口はシート 02 で退役する(その時 oauthFlow も消える)
 */
export const FIREBASE_LOGIN_ENTRIES = OAUTH_PROVIDER_IDS;
export type FirebaseLoginEntry = keyof typeof FIREBASE_LOGIN_ENTRIES;
