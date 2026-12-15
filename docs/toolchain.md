# Toolchain

Plan clipboard:3ehZgZQhxvio, step 2 (2026-10-27).

## TypeScript 7 (typecheck only)

- `typescript` is `7.0.2` (the Go compiler, released 2026-07-08), pinned exactly. `npm run typecheck` runs `tsc --noEmit`:
  about 0.8 s for the app against 3.3 s with 6.0.3.
- Typecheck only: Metro never runs `tsc`. `babel-preset-expo` strips the types, so the compiler's JavaScript API, which
  TypeScript 7 no longer has (its root export is only the version), is not needed by the build.
- Expo 58 accepts it: the CLI only checks that `typescript/package.json` resolves (`TypeScriptProjectPrerequisite`), Metro's
  TypeScript resolver works without the package (`createTypescriptResolver`), and `expo config --type prebuild` and
  `expo export --platform web` run as before. Expo's `bundledNativeModules.json` does not pin `typescript`, so `expo install
  --check` says nothing about it.
- `expo/tsconfig.base` already uses what TypeScript 7 keeps (`moduleResolution: bundler`, `module: preserve`, no `baseUrl`):
  the app's `tsconfig.json` needed no change.
- Back to 6: `npm install -D --save-exact typescript@6.0.3`. Nothing else depends on the version.

## React Compiler

- On through `app.json` → `experiments.reactCompiler: true` (`babel-plugin-react-compiler` 1.0.0, target React 19). The web
  export carries its memo cache in 69 places.
- It skips a whole component when any function inside it uses syntax it cannot lower yet; the component then runs as plain
  React. `npm run check:compiler` lists each skip with its reason. What it does not lower (Babel plugin 1.0):
  `try { } finally { }`, `throw` inside `try`, `??=`, `x++` on a module variable. The app keeps those in module-level helpers
  (`src/lib/busy.ts`), outside components.

## @space/contracts

- Types and the dock's helpers come from SpaceApp's own `@space/contracts`, vendored in `vendor/space-contracts` by
  `npm run sync:contracts` (from `/srv/space/packages/contracts/dist`, read only). Every `.d.ts` is copied; JavaScript only
  for the modules the app imports values from (`nous`, `nous-goals`, `nous-pane-board`, `notifications`, `plan-map`,
  `app-signin`) and what they import, with `zod` as their one dependency.
- Import values by module, `import { needsYouAsk } from '@space/contracts/notifications'`, never from the root, which has
  no JavaScript in the vendored copy (Metro refuses it) so the app does not bundle all 86 modules.
- After a SpaceApp change to the contracts: `npm run sync:contracts`, then `npm run typecheck`; the preview fixtures are typed
  against the same contracts, so a changed shape fails there first.
