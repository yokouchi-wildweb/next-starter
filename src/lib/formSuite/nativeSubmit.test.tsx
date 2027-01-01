// AppForm のサーバーの描画の検査: ページの script が動く前の送信(ブラウザの素の送信)で打った値を URL に出さない(method="dialog" = 何も起きない)。
// 実行: pnpm test src/lib/formSuite/nativeSubmit.test.tsx
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement, type FormHTMLAttributes, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { useForm } from "react-hook-form";

import { NavigationPortProvider } from "@/components/Navigation/NavigationPort";

import { AppForm } from "./index";

const noop = () => {};
const port = {
  router: { push: noop, replace: noop, back: noop, forward: noop, refresh: noop, prefetch: noop },
  judgeLink: () => undefined,
  linkAttributes: {},
  createUnsavedSource: () => ({ set: noop, dispose: noop }),
};

const formTag = (formProps: Pick<FormHTMLAttributes<HTMLFormElement>, "method"> = {}): string => {
  const Form = (): ReactNode => {
    const methods = useForm<{ title: string }>({ defaultValues: { title: "" } });
    const props = { methods, onSubmit: noop, children: createElement("input", methods.register("title")), ...formProps };
    return createElement(AppForm<{ title: string }>, props);
  };
  const portProps = { value: port, children: createElement(Form) };
  const html = renderToStaticMarkup(createElement(NavigationPortProvider, portProps));
  return /<form[^>]*>/.exec(html)?.[0] ?? "";
};

test("AppForm: 既定の method は dialog、呼び手が渡した method が勝つ", () => {
  assert.match(formTag(), / method="dialog"/);
  assert.match(formTag({ method: "get" }), / method="get"/);
});
