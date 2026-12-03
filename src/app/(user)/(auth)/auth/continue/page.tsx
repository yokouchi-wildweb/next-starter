// src/app/(user)/(auth)/auth/continue/page.tsx
// 1 行スイッチ(下流所有)。画面を差し替えるときは import 先を ./_components/<Name>Screen に向ける

export { AuthContinueScreen as default, generateMetadata } from "./_screen/AuthContinueScreen";
