import { it } from "@effect/vitest";
import { expect } from "vite-plus/test";
import * as S from "effect/Schema";
import * as K from "@kitchen/contracts";
import { allocate, shortages } from "../src/planning.ts";

const milk = { food: "latte", unit: "ml", qty: 500 } as const;

const day = "2026-12-12";

const lot = { ...milk, place: "fridge", received: "2026-12-10" } as const;

const state: K.State = {
  revision: 0,
  lots: [
    { ...lot, id: "later", qty: 700, expires: "2026-12-20" },
    { ...lot, id: "old", qty: 200, expires: "2026-12-10" },
    { ...lot, id: "first", qty: 300, expires: "2026-12-13" },
  ],
  orders: [],
  closed: [],
  seenLots: [],
  recipes: [],
  meals: [],
};

it("uses the nearest expiry across lots and combines repeated ingredients", () => {
  expect(
    allocate(state, day, [
      { ...milk, qty: 400 },
      { ...milk, qty: 100 },
    ]),
  ).toMatchObject([
    { id: "first", qty: 300 },
    { id: "later", qty: 200 },
  ]);
  expect(shortages(state, day, [milk, milk, milk])).toMatchObject([{ qty: 500, buy: 500 }]);
  expect(shortages(state, day, [{ ...milk, unit: "g" }])).toMatchObject([{ qty: 500 }]);
});

it("rejects dates which roll over into another month", () => {
  expect(S.is(K.Day)("2026-02-29")).toBe(false);
  expect(S.is(K.Day)("2028-02-29")).toBe(true);
});
