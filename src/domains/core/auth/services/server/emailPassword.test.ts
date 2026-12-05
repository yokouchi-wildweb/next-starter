// src/domains/core/auth/services/server/emailPassword.test.ts
// メール + パスワードを誰が使えるか(./emailPassword.ts)の表: 口 auth の実装(local / firebase)× スイッチ userEmailPassword(入 / 切)×
// ロールの区分(admin: admin・editor / user: user・contributor)。設定は引数で渡す(DB なし)
// 実行: pnpm test src/domains/core/auth/services/server/emailPassword.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, test } from "node:test";
import assert from "node:assert/strict";

let mod: typeof import("./emailPassword");
before(async () => {
  mod = await import("./emailPassword");
});

const settings = {
  localOn: { selected: "local", userEmailPassword: true },
  localOff: { selected: "local", userEmailPassword: false },
  firebaseOn: { selected: "firebase", userEmailPassword: true },
  firebaseOff: { selected: "firebase", userEmailPassword: false },
} as const;

test("管理者の区分(admin・editor)は実装・スイッチに関わらずいつも使える(自前のパスワードも)", () => {
  for (const setting of Object.values(settings)) {
    for (const role of ["admin", "editor"]) {
      assert.equal(mod.emailPasswordOpenFor(role, setting), true, `${role} ${JSON.stringify(setting)}`);
      assert.equal(mod.ownPasswordOpenFor(role, setting), true, `${role} ${JSON.stringify(setting)}`);
    }
  }
});

test("一般の利用者: メール + パスワードはスイッチが入の時だけ(local と firebase で同じ)", () => {
  for (const role of ["user", "contributor"]) {
    assert.equal(mod.emailPasswordOpenFor(role, settings.localOn), true);
    assert.equal(mod.emailPasswordOpenFor(role, settings.firebaseOn), true);
    assert.equal(mod.emailPasswordOpenFor(role, settings.localOff), false);
    assert.equal(mod.emailPasswordOpenFor(role, settings.firebaseOff), false);
  }
});

test("一般の利用者: 自前のパスワードは口 auth が local でスイッチが入の時だけ(firebase では Firebase のパスワード)", () => {
  for (const role of ["user", "contributor"]) {
    assert.equal(mod.ownPasswordOpenFor(role, settings.localOn), true);
    assert.equal(mod.ownPasswordOpenFor(role, settings.localOff), false);
    assert.equal(mod.ownPasswordOpenFor(role, settings.firebaseOn), false);
    assert.equal(mod.ownPasswordOpenFor(role, settings.firebaseOff), false);
  }
});

test("ロールが無い・知らないロールは一般の利用者と同じ", () => {
  for (const role of [null, undefined, "", "unknown-role"]) {
    assert.equal(mod.emailPasswordOpenFor(role, settings.localOff), false);
    assert.equal(mod.ownPasswordOpenFor(role, settings.firebaseOn), false);
  }
});

test("メールでの新規登録はスイッチだけで決まる。断りは 403 email_password_closed", () => {
  assert.equal(mod.emailSignupOpen(settings.localOn), true);
  assert.equal(mod.emailSignupOpen(settings.firebaseOn), true);
  assert.equal(mod.emailSignupOpen(settings.localOff), false);
  assert.equal(mod.emailSignupOpen(settings.firebaseOff), false);
  const error = new mod.EmailPasswordClosedError();
  assert.equal(error.status, 403);
  assert.equal(error.code, "email_password_closed");
});
