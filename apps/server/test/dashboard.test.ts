import { it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Exit from "effect/Exit";
import * as Base64 from "effect/encoding/Base64";
import * as TestClock from "effect/testing/TestClock";
import { expect } from "vite-plus/test";
import { kitchenHandler } from "../src/mcp.ts";
import { basic, call, configWith, dashboard, local, password, tokens } from "./client.ts";

// Wednesday 16 December 2026, 10:00 in Milan.
const now = Date.parse("2026-12-16T09:00:00Z");

const day = "2026-12-16";

const at = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const clock = yield* TestClock.make();

    yield* clock.setTime(now);

    return yield* effect.pipe(Effect.provideService(Clock.Clock, clock));
  }).pipe(Effect.scoped);

const withConfig = (dashboardPassword?: string) =>
  Effect.provideService(ConfigProvider.ConfigProvider, configWith(dashboardPassword));

const seed = Effect.gen(function* () {
  yield* call({
    name: "Kitchen_SetTargets_send",
    commandId: "plan",
    as: "coach",
    input: {
      expectedRevision: 0,
      effectiveFrom: "2026-12-15",
      target: { kcal: 1900, protein: 130, carbs: 0, fat: 55 },
    },
  });

  yield* call({
    name: "Kitchen_ReceiveStock_send",
    commandId: "receipt",
    input: {
      lots: [
        {
          id: "pasta",
          food: "spaghetti",
          unit: "g",
          qty: 500,
          place: "pantry",
          received: day,
          estimated: true,
        },
        {
          id: "old-cheese",
          food: "pecorino",
          unit: "g",
          qty: 10,
          place: "pantry",
          received: "2026-12-13",
          expires: "2026-12-14",
          estimated: true,
        },
        {
          id: "cheese",
          food: "pecorino",
          unit: "g",
          qty: 30,
          place: "fridge",
          received: day,
          expires: "2026-12-17",
        },
      ],
    },
  });

  yield* call({
    name: "Kitchen_RecordOutsideMeal_send",
    commandId: "lunch",
    input: {
      day,
      id: "lunch",
      title: "Synthetic lunch",
      nutrition: { kcal: 700, protein: 40, carbs: 80, fat: 20, source: "synthetic" },
    },
  });
});

const styleHash = Effect.fn("styleHash")(function* (html: string) {
  const digest = yield* Digest.Digest;

  const css = Option.getOrElse(
    Option.fromNullishOr(/<style>([^<]*)<\/style>/.exec(html)?.[1]),
    () => "",
  );

  const hash = yield* digest.digest(Digest.sha256, new TextEncoder().encode(css));

  return "'sha256-" + Base64.encode(hash) + "'";
});

it.layer(local, { buildPerTest: true, excludeTestServices: true })("Kitchen dashboard", (it) => {
  it.effect("challenges missing, wrong and bearer credentials without caching", () =>
    Effect.gen(function* () {
      for (const authorization of [
        "",
        basic(password + "x"),
        "Basic " + Base64.encode("chef:" + password),
        "Bearer " + tokens.CHEF_TOKEN,
      ]) {
        const page = yield* dashboard(authorization, "GET");

        expect(page.status).toBe(401);
        expect(page.headers.get("www-authenticate")).toBe('Basic realm="Kitchen", charset="UTF-8"');
        expect(page.headers.get("cache-control")).toBe("no-store");
        expect(page.body).toBe("");
      }

      expect((yield* dashboard(basic(password), "POST")).status).toBe(405);
    }),
  );

  it.effect("renders synthetic stock, meals and targets as a static page without writing", () =>
    Effect.gen(function* () {
      yield* seed;

      const before = yield* call({ name: "Kitchen_Inventory_ask", input: { day } });
      const page = yield* at(dashboard(basic(password), "GET"));
      const after = yield* call({ name: "Kitchen_Inventory_ask", input: { day } });

      expect(page.status).toBe(200);
      expect(page.headers.get("content-type")).toBe("text/html; charset=utf-8");
      expect(page.headers.get("cache-control")).toBe("no-store");
      expect(page.headers.get("x-content-type-options")).toBe("nosniff");

      expect(page.headers.get("content-security-policy")).toBe(
        "default-src 'none'; style-src " +
          (yield* styleHash(page.body)) +
          "; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      );

      expect(page.body).toMatch(/^<!doctype html><html lang="en"><head>.*<title>Kitchen<\/title>/);
      expect(page.body).not.toMatch(/<script|\sstyle=|\son[a-z]+=|<form|<input|<button/i);

      for (const text of [
        "Wednesday, 16 December 2026 · Milan",
        "Target 1,900 kcal",
        "1,200 kcal left",
        "<small>/ 0 g</small>",
        "+80 g over",
        "No target: Mon",
        "Nothing logged: Mon, Tue",
        "Targets missing on some days",
        "Cacio e pepe",
        "Missing 20 g Pecorino",
        "Check quantity · Spaghetti",
        "Expired 10 g",
        "Low · Pecorino 30 g of 50 g",
        "Exp 17 Dec",
        "No items in Freezer.",
        "No open carts or orders.",
      ])
        expect(page.body).toContain(text);

      expect(page.body).not.toContain("NaN");
      expect(page.body).not.toContain("~0 g");
      expect(after).toEqual(before);
    }),
  );

  it.effect("keeps /dashboard closed on a deployment without the secret", () =>
    Effect.gen(function* () {
      const page = yield* dashboard(basic(password), "GET").pipe(withConfig());

      expect(page.status).toBe(401);
      expect(page.headers.get("www-authenticate")).toBeNull();

      const empty = yield* dashboard(basic(""), "GET").pipe(withConfig(""));

      expect(empty.status).toBe(401);
    }),
  );

  it.effect("refuses to start with a short secret or one reused from a role token", () =>
    Effect.gen(function* () {
      for (const secret of ["too-short", tokens.CHEF_TOKEN, tokens.COACH_TOKEN]) {
        const exit = yield* Effect.exit(kitchenHandler.pipe(withConfig(secret)));

        expect(Exit.hasDies(exit)).toBe(true);
      }
    }),
  );
});
