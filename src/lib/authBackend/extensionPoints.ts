// src/lib/authBackend/extensionPoints.ts
// src/lib/authBackend の拡張点の宣言(リテラルだけ。読み手 = src/lib/districtMap/declarations.mjs)。書式: scripts/structure/extensions/README.md

export const extensionPoints = {
  // 選ぶ点(D2・D20): 認証の口のサーバーの側。実装 = plugs/auth/<名前>.ts の declaration + adapter、選ぶのは選択表 backend-selection.json の auth。
  // 選ぶのは一般の利用者の自社の資格の持ち主。自前(local)の操作は選択に依らず公開の入口がいつも出す。
  // 生成物 ./extensions/auth.ts が選んだ 1 つの adapter だけを読む。compat = 今までの実装 firebase
  auth: {
    change: "add",
    plugs: true,
    export: "adapter",
    type: { from: "@/lib/authBackend/points", name: "AuthAdapter" },
    side: "server",
    select: {
      port: "auth",
      optional: false,
      words: [
        "createAccount",
        "updateAccount",
        "deleteAccount",
        "getAccount",
        "findAccountByEmail",
        "verifyCredential",
        "revokeSessions",
        "createEmailLink",
      ],
      compat: { from: "fixed", value: "firebase" },
    },
  },
  // 選ぶ点: 認証の口の画面の側。口 auth の点なので、選択表 backend-selection.json の auth が server の点 auth と同じ名前の項目を選ぶ。
  // 実装 = plugs/authClient/<名前>.ts の declaration + adapter。生成物 ./extensions/authClient.ts が選んだ 1 つの adapter だけを読む。compat = 今までの実装 firebase
  authClient: {
    change: "add",
    plugs: true,
    export: "adapter",
    type: { from: "@/lib/authBackend/points", name: "AuthClientAdapter" },
    side: "client",
    select: {
      port: "auth",
      optional: false,
      words: [
        "signInWithPassword",
        "signInWithToken",
        "signOut",
        "observeSession",
        "getIdToken",
        "verifyPasswordResetCode",
        "confirmPasswordReset",
        "checkActionCode",
        "applyActionCode",
        "signInWithEmailLink",
        "changePassword",
        "linkPhoneNumber",
      ],
      compat: { from: "fixed", value: "firebase" },
    },
  },
  // 外部ログインの増設点(D22・D5): 外部の提供元(Google・LINE …)でのログインはこの点の項目だけを通す。口 auth の選ぶ点とは別で、どの実装を選んでも並ぶ。
  // 項目 = <lib>/plugs/loginMethods/<名前>.ts の export const method(lib の plugs にだけ置く。DB を持たない)。
  // 一覧と結び目は生成物 src/wiring/authBackend.ts(lib は一覧を読まない)。上流の項目は 0
  loginMethods: {
    change: "add",
    plugs: true,
    export: "method",
    type: { from: "@/lib/authBackend/points", name: "LoginMethodItem" },
    side: "server",
    target: "wiring",
  },
};

// 結び目: src/wiring/authBackend.ts の loginMethodRegistry = wireLoginMethods({ loginMethods: 門番で絞った一覧 })。
// 読み手は route・wiring の呼び手で、ドメイン認証へ引数で渡す(ドメインは wiring を読まない)
export const wire = { name: "wireLoginMethods", export: "loginMethodRegistry", side: "server" };
