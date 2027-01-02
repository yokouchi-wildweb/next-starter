// src/domains/core/auth/services/server/emailPassword.test.ts
// メール + パスワードを誰が使えるか(./emailPassword.ts)の表: スイッチ userEmailPassword(入 / 切)×
// ロールの区分(admin: admin・editor / user: user・contributor)。設定は引数で渡す(DB なし)
// 実行: pnpm test src/domains/core/auth/services/server/emailPassword.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, test } from "node:test";
import assert from "node:assert/strict";

let mod: typeof import("./emailPassword");
before(async () => {
  mod = await import("./emailPassword");
});

const on = { userEmailPassword: true };
const off = { userEmailPassword: false };

test("管理者の区分(admin・editor)はスイッチに関わらずいつも使える", () => {
  for (const setting of [on, off]) {
    for (const role of ["admin", "editor"]) assert.equal(mod.emailPasswordOpenFor(role, setting), true, `${role} ${JSON.stringify(setting)}`);
  }
});

test("一般の利用者: スイッチが入の時だけ。ロールが無い・知らないロールも同じ", () => {
  for (const role of ["user", "contributor", null, undefined, "", "unknown-role"]) {
    assert.equal(mod.emailPasswordOpenFor(role, on), true, String(role));
    assert.equal(mod.emailPasswordOpenFor(role, off), false, String(role));
  }
});

test("メールでの新規登録はスイッチだけで決まる。断りは 403 email_password_closed", () => {
  assert.equal(mod.emailSignupOpen(on), true);
  assert.equal(mod.emailSignupOpen(off), false);
  const error = new mod.EmailPasswordClosedError();
  assert.equal(error.status, 403);
  assert.equal(error.code, "email_password_closed");
});
