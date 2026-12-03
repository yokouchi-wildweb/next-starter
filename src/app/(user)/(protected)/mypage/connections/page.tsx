// src/app/(user)/(protected)/mypage/connections/page.tsx
// 1 行スイッチ(下流所有)。画面を差し替えるときは import 先を ./_components/<Name>Screen に向ける

export { MyPageConnectionsScreen as default, generateMetadata } from "./_screen/MyPageConnectionsScreen";
