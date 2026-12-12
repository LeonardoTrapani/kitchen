// Lint config for the whole repo; vite.config.ts uses it as `lint` and `fmt` reuses its ignores.
// anti-slop is vendored in tools/oxlint/anti-slop from K-Mistele/anti-slop (see its UPSTREAM.md),
// installed with its install-anti-slop skill. Run it through `effect-tsgo --tsrs-lint`, which loads
// the Effect rules (`effecttsgo/*`); plain `vp lint` rejects them.
import { presets } from "@effect/tsgo/oxlint-presets";
import * as Arr from "effect/Array";
import * as Record from "effect/Record";
import type { OxlintConfig } from "vite-plus/lint";

import {
  effectJevPluginName,
  effectSourceJevRules,
  effectTestJevRules,
} from "./tools/oxlint/anti-slop/jev/effect-rules.ts";
import {
  martinFowlerJevPluginName,
  martinFowlerJevRules,
} from "./tools/oxlint/anti-slop/martinfowler/jev-rules.ts";

type Severity = "error" | "warn" | "off";

const severities = (plugin: string, rules: ReadonlyArray<{ id: string }>, severity: Severity) =>
  Record.fromIterableWith(rules, (rule) => [`${plugin}/${rule.id}`, severity]);

const effectTsgoPresets = Record.values(presets);

const effectTsgoRules = Record.fromIterableWith(
  Arr.flatMap(effectTsgoPresets, (preset) => Record.keys<string, unknown>(preset.rules ?? {})),
  (rule): [string, Severity] => [rule, "error"],
);

const testFiles = ["**/*.test.*", "**/*.spec.*", "**/test/**", "**/tests/**", "**/__tests__/**"];

export default {
  extends: effectTsgoPresets,
  ignorePatterns: [
    ".agent/**",
    ".agents/**",
    ".claude/**",
    ".codex/**",
    ".cursor/**",
    ".t3/**",
    "tools/oxlint/anti-slop/**",
    "tools/oxlint/oxlint-plugin-jev/**",
  ],
  jsPlugins: [
    { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
    { name: "anti-slop", specifier: "./tools/oxlint/anti-slop/index.ts" },
    { name: "anti-slop-effect", specifier: "./tools/oxlint/anti-slop/effect/index.ts" },
    { name: "anti-slop-martinfowler", specifier: "./tools/oxlint/anti-slop/martinfowler/index.ts" },
    { name: "landmines", specifier: "./tools/oxlint/anti-slop/plugins/landmines.ts" },
    { name: "ai-guard", specifier: "./tools/oxlint/anti-slop/plugins/ai-guard.ts" },
    { name: "effect", specifier: "./tools/oxlint/anti-slop/plugins/effect.ts" },
    { name: "enfect", specifier: "./tools/oxlint/anti-slop/plugins/enfect.ts" },
    // Jev: plain-English questions answered by a paid decision model. They run when
    // TYPESAFE_API_KEY is set, skip with a warning without it, and fail CI without it.
    { name: "anti-slop-effect-jev", specifier: "./tools/oxlint/anti-slop/jev/plugin.ts" },
    {
      name: "anti-slop-martinfowler-jev",
      specifier: "./tools/oxlint/anti-slop/martinfowler/jev-plugin.ts",
    },
  ],
  rules: {
    ...effectTsgoRules,
    "effecttsgo/missing-pipeable-signature": "off",
    // Kitchen is a private monorepo pinned to exact Effect 4 versions and built on @alchemy.run/domain
    // (which exposes effect/rpc/RpcMiddleware on every Command/View/Api and tests with @effect/vitest).
    "effecttsgo/api-stability-leak": "off",
    "effecttsgo/unstable-api-usage": "off",
    // Effect UI (@effect/ui, @effect/ui-kit) is in public preview: every API it exports is marked experimental,
    // so this rule would flag every line of a web app. The snapshot is pinned in the catalog instead.
    "effecttsgo/experimental-api-usage": "off",

    "vite-plus/prefer-vite-plus-imports": "error",
    "oxc/no-accumulating-spread": "error",
    complexity: ["warn", { max: 15 }],
    "typescript/no-explicit-any": "error",
    "typescript/no-non-null-assertion": "error",

    "anti-slop/max-ternary-depth": ["error", { maxDepth: 2 }],
    "anti-slop/no-array-filter-map": "error",
    "anti-slop/no-chained-type-assertions": "error",
    "anti-slop/no-conditional-spread": "error",
    "anti-slop/no-dev-env-branch": "error",
    "anti-slop/no-disabled-type-assertion-rules": "error",
    "anti-slop/no-instanceof": "error",
    "anti-slop/no-known-value-widening": "error",
    "anti-slop/no-module-mocking": "error",
    "anti-slop/no-object-parameters": "error",
    "anti-slop/no-reduce-accumulator-copy": "error",
    "anti-slop/no-reflect-apply": "error",
    "anti-slop/no-reflect-get": "error",
    "anti-slop/no-reprovide-ambient-service": "error",
    "anti-slop/no-runtime-typeof": "error",
    "anti-slop/no-shape-in-symbol-names": "error",
    "anti-slop/no-unknown-parameters": "error",
    "anti-slop/no-unknown-returns": "error",
    "anti-slop/no-unknown-type-aliases": "error",
    "anti-slop/no-unsafe-dictionary-type": "error",
    "anti-slop/no-widen-then-assert": "error",
    "anti-slop/require-readable-spacing": "error",
    "anti-slop/require-safety-comment-for-type-assertion": "error",

    "anti-slop-effect/no-manual-effect-error-tag": "error",
    "anti-slop-effect/no-manual-tag-comparison": "error",
    "anti-slop-effect/no-manual-tagged-construction": "error",
    "anti-slop-effect/no-manual-tagged-type": "error",
    "anti-slop-effect/no-ordie-in-service-construction": "error",
    "anti-slop-effect/no-service-constructor-imports": "error",
    "anti-slop-effect/no-service-parameters": "error",
    "anti-slop-effect/no-static-effect-service-forwarders": "error",
    "anti-slop-effect/no-test-code-in-src": "error",
    "anti-slop-effect/no-unbounded-retry": "error",
    "anti-slop-effect/prefer-effect-match": "error",
    "anti-slop-effect/prefer-tagged-error-handling": "error",
    "anti-slop-effect/prefer-yield-service": "error",
    "anti-slop-effect/require-cause-when-narrowing": "error",
    "anti-slop-effect/require-operation-span": "error",
    "anti-slop-effect/require-service-make-layer": "error",
    "anti-slop-effect/stream-large-files": "error",
    "anti-slop-effect/throw-in-effect-gen": "error",

    "anti-slop-martinfowler/global-data": "warn",
    "anti-slop-martinfowler/long-function": ["warn", { maxStatements: 30, maxLines: 80 }],
    "anti-slop-martinfowler/long-parameter-list": ["warn", { max: 4 }],
    "anti-slop-martinfowler/loops": "warn",
    "anti-slop-martinfowler/mutable-data": "warn",
    "anti-slop-martinfowler/mysterious-name": "warn",
    "anti-slop-martinfowler/repeated-switches": "warn",

    "landmines/strict-msw": "error",
    "landmines/no-fixed-sleep": "error",
    "landmines/no-unsignaled-poll": "error",
    "landmines/no-flake-masking": "error",

    "ai-guard/no-placeholder-implementation": "error",
    "ai-guard/no-test-env-branch": "error",
    "ai-guard/no-tautological-assertion": "error",
    "ai-guard/no-assertionless-test": "error",
    "ai-guard/no-undeclared-import": "error",
    "ai-guard/no-silent-fallback": "error",

    "effect/noAliasTestLayer": "error",
    "effect/noEagerAcquire": "error",
    "effect/noManagedRuntimeInEffect": "error",
    "effect/noPerCallCacheConstruction": "error",
    "effect/noPointFreeLog": "error",
    "effect/noRunCollectOnUnboundedStream": "error",
    "effect/noSilentCatchAll": "error",
    "effect/noUnboundedConcurrency": "error",
    "effect/requireSuppressionReason": "error",
    "effect/requireForceKillAfter": "error",

    "enfect/effect-promise-vs-trypromise": "error",
    "enfect/prefer-redacted-config": "error",
    "enfect/avoid-option-getorthrow": "error",
    "enfect/effect-run-in-body": "error",
    "enfect/no-cause-in-http-response": "error",
    "enfect/no-effect-ignore-then-as": "error",
    "enfect/avoid-expect-in-if": "error",
    "enfect/yield-in-for-loop": "warn",
    "enfect/prefer-duration-constructors": "error",
    "enfect/avoid-mutable-state": "error",
    "enfect/prefer-option-over-null": "error",

    ...severities(effectJevPluginName, effectSourceJevRules, "error"),
    ...severities(martinFowlerJevPluginName, martinFowlerJevRules, "warn"),
  },
  overrides: [
    {
      files: testFiles,
      rules: {
        complexity: "off",
        "anti-slop-effect/throw-in-effect-gen": "off",
        "effect/noUnboundedConcurrency": "off",
        "enfect/effect-promise-vs-trypromise": "off",
        "enfect/avoid-option-getorthrow": "off",
        "enfect/effect-run-in-body": "off",
        ...severities(effectJevPluginName, effectSourceJevRules, "off"),
        ...severities(effectJevPluginName, effectTestJevRules, "error"),
        ...severities(martinFowlerJevPluginName, martinFowlerJevRules, "off"),
      },
    },
    {
      // `@alchemy.run/domain@2.0.0-beta.87` types `Domain.Rejection.make` without `Cause.YieldableError`
      // and uses `new` for commands, events and rejections across its docs and examples.
      files: ["packages/domain/**"],
      rules: {
        "effecttsgo/new-schema-class": "off",
      },
    },
    // Entry points, the only files that may run an Effect, get an override for
    // `enfect/effect-run-in-body` when they exist (a Worker's entry, a CLI's main).
    {
      files: ["apps/*/src/main.ts"],
      rules: {
        "enfect/effect-run-in-body": "off",
      },
    },
  ],
  options: { typeAware: true },
} satisfies OxlintConfig;
