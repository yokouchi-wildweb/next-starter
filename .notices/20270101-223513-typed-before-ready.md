# DOWNSTREAM NOTICE id:20270101-223513-typed-before-ready
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261026-152333-shared-shelf.4r | commit:- (this commit)
date: 2027-01-01T22:35:13+09:00
severity: info
checkpoint: typed-before-ready
change: (1) what a person types, or a switch they press, between the first paint and the page script being ready now stays in the shelf's inputs (Input, PasswordInput, NumberInput, DateInput, DatetimeInput, TimeInput, OneTimeCodeInput, Textarea, StepperInput, SwitchInput, ColorInput, the page jump of Pagination, and the formSuite inputs over them) and is handed to the field's own onChange once | (2) new hook useTypedBeforeReady from @/components/Primitives/Input for a raw <input> / <textarea> | (3) cards components/Primitives and lib/formSuite: key typed_before_ready | props and callers are unchanged
why: the value was cleared when the page became ready: all of it on /signup, /forgot-password and /password/reset, the other field on /login and /admin/login, and the form sent ""
required_actions: none
verify: `pnpm test src/components/Input/typedBeforeReady.render.test.tsx` passes
manual_steps: -
refs: src/components/Primitives/Input/useTypedBeforeReady.ts, src/components/Primitives/Input/README.md (Internals), .claude/rules/items/components/Primitives.md
notes: not carried: a Textarea that starts with a server value (React rewrites it during hydration), file, radio, hidden, an input without value / checked | checkbox, radio group and select of the shelf are buttons: a press before ready does nothing, as before | an onChange that saves or requests at once does so once, as the same typing would | the event handed over is built by the hook (target and currentTarget = the field, no native input event) | optional: a raw input of your own that shows in the first HTML can use the hook or the shelf's part; seen on 2027-01-01: next-vnx src/app/lab/002-ai-dialogue/_screen/AiDialogueView.tsx, TriQ floor-tables/editor/_components/TablePropertyPanel.tsx, oripa-do and pandora secret-shop/_components/CounterScreen.tsx (a checkbox) | a browser's own fill-in was imitated (values set with no event), a real password manager was not tried | checked on a production build on our machine with the scripts held back: Chromium, Firefox, WebKit; a Japanese conversion in progress in Chromium only
