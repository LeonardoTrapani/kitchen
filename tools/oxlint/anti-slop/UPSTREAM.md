# anti-slop (vendored)

- Source: https://github.com/K-Mistele/anti-slop, a fork of https://github.com/dmmulroy/anti-slop
- Commit: 13b020367525e8c6efe6cede8f387697b2a8d907 (no tag; `package.json` says 0.1.2)
- Installed on 2026-11-27 with that commit's `skills/install-anti-slop/scripts/install.mjs --jev`, which copied `skills/install-anti-slop/assets/anti-slop/` here and `assets/oxlint-plugin-jev/` to `../oxlint-plugin-jev/`.
- Jev fork: see `../oxlint-plugin-jev/UPSTREAM.md` (K-Mistele/oxlint-plugin-jev at fac16262dfcf13f5733a7b391d34d2f6e4b626fb).
- `LICENSE` is the source repository's root MIT license, copied beside the plugin.

## Plugins in use

`index.ts`, `effect/index.ts`, `martinfowler/index.ts`, `plugins/{landmines,ai-guard,effect,enfect}.ts`, `jev/plugin.ts`, `martinfowler/jev-plugin.ts`, plus `modes/lint.ts`, `integrity/run.ts` and `diff-rules/run.ts` as scripts. `xstate/` is unused and kept as upstream ships it.

## Deviations

- No edits to the vendored files.
- `@interfere/landmines` is pinned at 0.1.1, not the latest: 0.2.0 and later drop the `./testing` export that `plugins/landmines.ts` imports.
- `@effect/tsgo` is 0.73.7 and `effect` 4.1.6: the newer releases were inside pnpm's minimum release age on install day. 0.73.7 lists Oxlint 1.94.0 and tsrs 7.1.0-beta.tsrs4, the versions Vite+ 1.8.0 pins.
- `integrity` runs only when the base commit already has `oxlint.config.ts` (pre-push hook and CI), since the branch that introduces the config has nothing to weaken.

## Updating

Follow `skills/install-anti-slop/references/update.md` from the upstream commit you update to: stage the new upstream copy beside this one, three-way merge against the commit above, then update this file.
