import { it } from "@effect/vitest";
import * as Arr from "effect/Array";
import { expect } from "vite-plus/test";
import type * as K from "@kitchen/contracts";
import { dashboard } from "../src/dashboard.ts";

// Wednesday. The Milan week runs from Monday 14 to Sunday 20 December.
const day = "2026-12-16";

const lot = { place: "fridge", received: "2026-12-14" } as const;

const recipe = {
  source: "https://ricette.giallozafferano.it/example.html",
  minutes: 20,
  rating: 8,
} as const;

const measured = { kcal: 600, protein: 30, carbs: 70, fat: 20, source: "synthetic" };

const meal = (id: string, mealDay: string, nutrition?: K.Nutrition): K.Dish => {
  const dish = {
    id,
    title: "Synthetic " + id,
    day: mealDay,
    ingredients: [],
    logs: [{ id, day: mealDay, percent: 100, by: "me" as const }],
    external: true,
  };

  return nutrition === undefined ? dish : { ...dish, nutrition };
};

const plan = { kcal: 2000, protein: 150, carbs: 220, fat: 60 };

const state: K.State = {
  revision: 7,
  lots: [
    { ...lot, id: "pasta", food: "spaghetti", unit: "g", qty: 500, place: "pantry" },
    { ...lot, id: "cheese", food: "pecorino", unit: "g", qty: 30, expires: "2026-12-17" },
    { ...lot, id: "milk", food: "latte", unit: "ml", qty: 200, expires: "2026-12-15" },
    { ...lot, id: "eggs", food: "uova", unit: "pc", qty: 2 },
    { ...lot, id: "late", food: "guanciale", unit: "g", qty: 100, received: "2026-12-18" },
  ],
  orders: [
    {
      id: "order",
      stage: "ordered",
      eta: "2026-12-17",
      items: [{ food: "pecorino", unit: "g", qty: 20 }],
    },
  ],
  closed: [],
  seenLots: [],
  recipes: [
    {
      ...recipe,
      id: "cacio",
      title: "Cacio e pepe",
      ingredients: [
        { food: "spaghetti", unit: "g", qty: 180 },
        { food: "pecorino", unit: "g", qty: 50 },
      ],
    },
    {
      ...recipe,
      id: "uova",
      title: "Uova al tegamino",
      rating: 6,
      ingredients: [{ food: "uova", unit: "pc", qty: 2 }],
    },
    {
      ...recipe,
      id: "doppio",
      title: "Synthetic favourite",
      rating: 10,
      ingredients: [
        { food: "guanciale", unit: "g", qty: 50 },
        { food: "passata", unit: "g", qty: 100 },
      ],
    },
    {
      ...recipe,
      id: "latte",
      title: "Latte caldo",
      rating: 3,
      ingredients: [{ food: "latte", unit: "ml", qty: 250 }],
    },
  ],
  meals: [
    meal("monday", "2026-12-14", measured),
    meal("tuesday", "2026-12-15"),
    meal("wednesday", day, measured),
  ],
  targets: [{ effectiveFrom: "2026-12-15", target: plan }],
};

it("marks each day of the Milan week and compares totals only when every elapsed day has a target", () => {
  const { week, today } = dashboard(state, day);

  expect(Arr.map(week.days, (d) => [d.day, d.status, d.target?.kcal])).toEqual([
    ["2026-12-14", "complete", undefined],
    ["2026-12-15", "partial", 2000],
    ["2026-12-16", "complete", 2000],
    ["2026-12-17", "upcoming", 2000],
    ["2026-12-18", "upcoming", 2000],
    ["2026-12-19", "upcoming", 2000],
    ["2026-12-20", "upcoming", 2000],
  ]);
  expect(week.totals).toEqual({ kcal: 1200, protein: 60, carbs: 140, fat: 40 });
  expect(week).not.toHaveProperty("target");
  expect(today.plan?.remaining).toEqual({ kcal: 1400, protein: 120, carbs: 150, fat: 40 });

  const covered = dashboard(
    { ...state, targets: [{ effectiveFrom: "2026-12-01", target: plan }] },
    day,
  );

  expect(covered.week.target).toEqual({ kcal: 6000, protein: 450, carbs: 660, fat: 180 });
});

it("flags low stock below one serving and keeps empty, expired and unreceived stock out", () => {
  const { inventory } = dashboard(state, day);

  expect(inventory.low).toEqual([
    { food: "pecorino", unit: "g", qty: 30, serving: 50, recipes: ["cacio"] },
  ]);
  expect(Arr.map(inventory.lots, (l) => [l.id, l.expired, l.expiring])).toEqual([
    ["pasta", false, false],
    ["cheese", false, true],
    ["milk", true, false],
    ["eggs", false, false],
  ]);
});

it("puts near misses with fewer gaps first and nets open orders from the default list", () => {
  const { cook, shopping } = dashboard(state, day);

  expect(Arr.map(cook.ready, (c) => c.id)).toEqual(["uova"]);
  // The favourite ranks higher but misses two foods, so the single-gap recipes come first.
  expect(Arr.map(cook.nearMiss, (c) => [c.id, c.missing.length])).toEqual([
    ["cacio", 1],
    ["latte", 1],
    ["doppio", 2],
  ]);
  expect(Arr.map(shopping.planned, (r) => r.id)).toEqual(["doppio", "cacio", "uova"]);
  expect(shopping.missing).toEqual([
    { food: "guanciale", unit: "g", qty: 50, incoming: 0, later: 0, cart: 0, buy: 50 },
    { food: "passata", unit: "g", qty: 100, incoming: 0, later: 0, cart: 0, buy: 100 },
    { food: "pecorino", unit: "g", qty: 20, incoming: 20, later: 0, cart: 0, buy: 0 },
  ]);
});
