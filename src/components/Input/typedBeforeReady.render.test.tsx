// 準備の前(サーバーの HTML が出てから hydration まで)に入った値の引き継ぎの検査(useTypedBeforeReady を棚の欄ごとに、jsdom の hydration で)。
// 実行: pnpm test src/components/Input/typedBeforeReady.render.test.tsx
import { after, afterEach, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createElement, StrictMode, Suspense, use, useState, type ChangeEvent, type ReactElement, type ReactNode } from "react";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
for (const name of ["HTMLElement", "HTMLInputElement", "HTMLTextAreaElement", "Node", "Element", "Event", "getComputedStyle"] as const) g[name] = dom.window[name];
g.IS_REACT_ACT_ENVIRONMENT = true;

let act: typeof import("react").act;
let client: typeof import("react-dom/client");
let renderToString: typeof import("react-dom/server").renderToString;
let units: Awaited<ReturnType<typeof loadUnits>>;
async function loadUnits() {
  const [primitives, number, password, date, time, stepper, toggle, color, pagination, port] = await Promise.all([
    import("@/components/Primitives/Input"),
    import("./NumberInput"),
    import("./PasswordInput"),
    import("./DateInput"),
    import("./TimeInput"),
    import("./StepperInput"),
    import("./SwitchInput"),
    import("./ColorInput"),
    import("@/components/Navigation/Pagination"),
    import("@/components/Navigation/NavigationPort"),
  ]);
  return { ...primitives, ...number, ...password, ...date, ...time, StepperInput: stepper.default, ...toggle, ...color, Pagination: pagination.default, ...port };
}
const errors: string[] = [];
const consoleError = console.error;
before(async () => {
  act = (await import("react")).act;
  client = await import("react-dom/client");
  ({ renderToString } = await import("react-dom/server"));
  units = await loadUnits();
});
beforeEach(() => {
  errors.length = 0;
  console.error = (...args: unknown[]) => void errors.push(args.map(String).join(" "));
});
afterEach(() => {
  console.error = consoleError;
  assert.deepEqual(errors, [], "hydration の警告・エラーが出ない");
});
after(() => dom.window.close());

/** サーバーの HTML を置き、準備の前の入力(typed)をしてから hydration する */
async function hydrate(element: ReactElement, typed: (box: HTMLElement) => void) {
  const box = document.createElement("div");
  document.body.append(box);
  box.innerHTML = renderToString(element);
  typed(box);
  await act(async () => void client.hydrateRoot(box, element, { onRecoverableError: (error) => errors.push(String(error)) }));
  return box;
}
const field = (box: HTMLElement, selector = "input, textarea") => box.querySelector(selector) as HTMLInputElement;
const type = (value: string, selector?: string) => (box: HTMLElement) => void (field(box, selector).value = value);

/** state を持つ親。onChange で受けた値を calls に残す */
function holder<V>(initial: V, draw: (value: V, set: (next: V) => void) => ReactNode) {
  const calls: V[] = [];
  const Holder = () => {
    const [value, setValue] = useState(initial);
    return draw(value, (next) => {
      calls.push(next);
      setValue(next);
    });
  };
  return { element: createElement(Holder), calls };
}
const textOf = (set: (next: string) => void) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(event.target.value);

for (const kind of ["text", "email", "password", "tel", "search", "url"]) {
  test(`引き継ぐ: type=${kind}`, async () => {
    const { element, calls } = holder("", (value, set) => <units.Input type={kind} value={value} onChange={textOf(set)} />);
    const box = await hydrate(element, type("fake"));
    assert.equal(field(box).value, "fake");
    assert.deepEqual(calls, ["fake"]);
  });
}

test("引き継ぐ: サーバーの値のある欄に足した文字・空で始まる Textarea", async () => {
  const text = holder("前", (value, set) => <units.Input value={value} onChange={textOf(set)} />);
  assert.equal(field(await hydrate(text.element, type("前と後"))).value, "前と後");
  assert.deepEqual(text.calls, ["前と後"]);
  const area = holder("", (value, set) => <units.Textarea value={value} onChange={textOf(set)} />);
  assert.equal(field(await hydrate(area.element, type("一行\n二行"))).value, "一行\n二行");
  assert.deepEqual(area.calls, ["一行\n二行"]);
});

test("引き継ぐ: パスワード・数・日付・時刻・増減・スイッチ・色・ページの番号", async () => {
  const password = holder("", (value, set) => <units.PasswordInput autoComplete="new-password" value={value} onChange={textOf(set)} />);
  await hydrate(password.element, type("FakePass-1"));
  assert.deepEqual(password.calls, ["FakePass-1"]);

  const number = holder(5, (value, set) => <units.NumberInput value={value} onChange={set} />);
  assert.equal(field(await hydrate(number.element, type("57"))).value, "57");
  assert.deepEqual(number.calls, [57]);

  const date = holder<string | null>(null, (value, set) => <units.DateInput value={value} onValueChange={(next) => set(next as string)} />);
  await hydrate(date.element, type("20270105"));
  assert.deepEqual(date.calls, ["2027-01-05"]);

  const time = holder<string | null>(null, (value, set) => <units.TimeInput value={value} onValueChange={(next) => set(next as string)} />);
  await hydrate(time.element, type("1230"));
  assert.deepEqual(time.calls, ["12:30"]);

  const stepper = holder(3, (value, set) => <units.StepperInput value={value} onValueChange={set} />);
  assert.equal(field(await hydrate(stepper.element, type("38"))).value, "38");
  assert.deepEqual(stepper.calls, [38]);

  const toggle = holder(false, (value, set) => <units.SwitchInput value={value} onChange={set} label="通知" />);
  const toggled = await hydrate(toggle.element, (box) => void (field(box).checked = true));
  assert.equal(field(toggled).checked, true);
  assert.deepEqual(toggle.calls, [true]);

  const color = holder("#000000", (value, set) => <units.ColorInput value={value} onChange={set} />);
  const colored = await hydrate(color.element, type("#123456", "input[type=color]"));
  assert.equal(field(colored, "input[type=text]").value, "#123456");
  assert.deepEqual(color.calls, ["#123456"]);

  const noop = () => {};
  const port = {
    router: { push: noop, replace: noop, back: noop, forward: noop, refresh: noop, prefetch: noop },
    judgeLink: () => undefined,
    linkAttributes: {},
    createUnsavedSource: () => ({ set: noop, dispose: noop }),
  };
  const pages = (
    <units.NavigationPortProvider value={port}>
      <units.Pagination page={1} perPage={10} total={100} usePageJump onPageChange={noop} />
    </units.NavigationPortProvider>
  );
  assert.equal(field(await hydrate(pages, type("7"))).value, "7");
});

test("onChange が絞る・断る欄: 打った文字そのままでなく、onChange の結果で終わる", async () => {
  const digits = holder("", (value, set) => <units.Input value={value} onChange={(event) => set(event.target.value.replace(/\D/g, ""))} />);
  assert.equal(field(await hydrate(digits.element, type("12a3"))).value, "123");
  const refuse = holder("", (value) => <units.Input value={value} onChange={() => {}} />);
  assert.equal(field(await hydrate(refuse.element, type("abc"))).value, "");
});

test("onChange は 1 回だけ: StrictMode(effect が 2 回走る)", async () => {
  const { element, calls } = holder("", (value, set) => <units.Input value={value} onChange={textOf(set)} />);
  const box = await hydrate(<StrictMode>{element}</StrictMode>, type("fake"));
  assert.equal(field(box).value, "fake");
  assert.deepEqual(calls, ["fake"]);
});

test("onChange は 1 回だけ: 止まって後から hydration する欄(Suspense)。待つ間に打った値も入る", async () => {
  const { element, calls } = holder("", (value, set) => <units.Input value={value} onChange={textOf(set)} />);
  let open = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  let waits = false;
  const Late = () => {
    if (waits) use(gate);
    return element;
  };
  const tree = (
    <Suspense fallback={<i />}>
      <Late />
    </Suspense>
  );
  const box = await hydrate(tree, () => void (waits = true));
  assert.deepEqual(calls, []);
  type("後から")(box);
  await act(async () => open());
  assert.equal(field(box).value, "後から");
  assert.deepEqual(calls, ["後から"]);
});

test("何もしない: 触っていない欄・型に合わないサーバーの値・hidden・file・radio・制御でない欄", async () => {
  const calls: string[] = [];
  const onChange = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void calls.push(event.target.value);
  const fields = (
    <>
      <units.Input value="そのまま" onChange={onChange} />
      <units.Input type="number" value={5} onChange={onChange} />
      <units.Input type="date" value="2027-01-01T00:00" onChange={onChange} />
      <units.Input readOnly value="固定" />
      <units.Textarea value={"一行\r\n二行"} onChange={onChange} />
    </>
  );
  await hydrate(fields, () => {});
  const typed = (
    <>
      <units.Input type="hidden" value="a" onChange={onChange} />
      <units.Input type="file" onChange={onChange} />
      <units.Input type="radio" checked={false} onChange={onChange} />
      <units.Input defaultValue="a" onChange={onChange} />
    </>
  );
  const box = await hydrate(typed, (html) => {
    const [hidden, , radio, free] = html.querySelectorAll("input");
    hidden.value = "b";
    radio.checked = true;
    free.value = "b";
  });
  assert.equal(box.querySelectorAll("input")[3].value, "b");
  assert.deepEqual(calls, []);
});

test("client だけで出た欄: 描画は 1 回、onChange も比べるための欄も無い。ref は欄を指し、外すと null", async () => {
  let draws = 0;
  const calls: string[] = [];
  const Probe = ({ value }: { value: string }) => {
    const { ref, shown } = units.useTypedBeforeReady<HTMLInputElement, string>(undefined, value, () => calls.push("x"));
    draws += 1;
    return <input ref={ref} value={String(shown)} onChange={() => {}} />;
  };
  const seen: (string | null)[] = [];
  const box = document.createElement("div");
  const root = client.createRoot(box);
  const createElementOf = document.createElement;
  let made = 0;
  document.createElement = function (this: Document, ...args: Parameters<Document["createElement"]>) {
    if (args[0] === "input") made += 1;
    return createElementOf.apply(this, args);
  } as Document["createElement"];
  try {
    await act(async () =>
      root.render(
        <>
          <Probe value="a" />
          <units.Input ref={(node) => void seen.push(node && node.value)} value="b" onChange={() => calls.push("y")} />
        </>,
      ),
    );
  } finally {
    document.createElement = createElementOf;
  }
  assert.equal(draws, 1);
  assert.equal(made, 2);
  assert.deepEqual(calls, []);
  await act(async () => root.unmount());
  assert.deepEqual(seen, ["b", null]);
});
