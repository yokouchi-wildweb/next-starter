// AppForm の欄の、準備の前に打った値の引き継ぎの検査(jsdom の hydration)。準備の後に打った時と同じ: 変更あり・離脱の守り・誤りなし・送る値。
// 欄ごとの検査は src/components/Input/typedBeforeReady.render.test.tsx
// 実行: pnpm test src/lib/formSuite/typedBeforeReady.render.test.tsx
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { useForm } from "react-hook-form";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
for (const name of ["HTMLElement", "HTMLInputElement", "HTMLTextAreaElement", "Node", "Element", "Event"] as const) g[name] = dom.window[name];
g.IS_REACT_ACT_ENVIRONMENT = true;
after(() => dom.window.close());

let suite: typeof import("./index");
let NavigationPortProvider: typeof import("@/components/Navigation/NavigationPort").NavigationPortProvider;
before(async () => {
  suite = await import("./index");
  ({ NavigationPortProvider } = await import("@/components/Navigation/NavigationPort"));
});

test("AppForm: 準備の前に打った値が残り、変更あり・守りが入り、誤りは出ず、その値を送る", async () => {
  const { act } = await import("react");
  const { hydrateRoot } = await import("react-dom/client");
  const { renderToString } = await import("react-dom/server");
  const errors: string[] = [];
  const consoleError = console.error;
  console.error = (...args: unknown[]) => void errors.push(args.map(String).join(" "));

  const guards: boolean[] = [];
  const sent: unknown[] = [];

  const noop = () => {};
  const port = {
    router: { push: noop, replace: noop, back: noop, forward: noop, refresh: noop, prefetch: noop },
    judgeLink: () => undefined,
    linkAttributes: {},
    createUnsavedSource: () => ({ set: (on: boolean) => void guards.push(on), dispose: noop }),
  };
  const Screen = () => {
    const methods = useForm({ defaultValues: { email: "", name: "前", count: null as number | null } });
    const report = { dirty: Object.keys(methods.formState.dirtyFields), errors: Object.keys(methods.formState.errors) };
    return (
      <suite.AppForm methods={methods} onSubmit={(values) => void sent.push(values)}>
        <suite.ControlledField control={methods.control} name="email" renderInput={(field) => <suite.ControlledEmailInput field={field} />} />
        <suite.ControlledField control={methods.control} name="name" renderInput={(field) => <suite.ControlledTextInput field={field} />} />
        <suite.ControlledField control={methods.control} name="count" renderInput={(field) => <suite.ControlledNumberInput field={field} />} />
        <output>{JSON.stringify(report)}</output>
      </suite.AppForm>
    );
  };
  const tree = (
    <NavigationPortProvider value={port}>
      <Screen />
    </NavigationPortProvider>
  );
  const box = document.createElement("div");
  document.body.append(box);
  box.innerHTML = renderToString(tree);
  const [email, , count] = box.querySelectorAll("input");
  email.value = "fake@example.invalid";
  count.value = "12";
  try {
    await act(async () => void hydrateRoot(box, tree, { onRecoverableError: (error) => errors.push(String(error)) }));
  } finally {
    console.error = consoleError;
  }
  const state = JSON.parse(box.querySelector("output")?.textContent ?? "{}");
  assert.deepEqual([...box.querySelectorAll("input")].map((input) => input.value), ["fake@example.invalid", "前", "12"]);
  assert.deepEqual(state, { dirty: ["email", "count"], errors: [] });
  assert.equal(guards.at(-1), true);
  await act(async () => void box.querySelector("form")?.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })));
  assert.deepEqual(sent, [{ email: "fake@example.invalid", name: "前", count: 12 }]);
  assert.deepEqual(errors, []);
});
