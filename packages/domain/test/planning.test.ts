import seed from "../data/foods.seed.json" with { type: "json" };
import { it } from "@effect/vitest";
import * as Arr from "effect/Array";
import { assert, expect } from "vite-plus/test";
import * as S from "effect/Schema";
import * as K from "@kitchen/contracts";
import { starter, additions, references } from "../src/starter.ts";
import { allocate, shortages, nutritionOf, options } from "../src/planning.ts";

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

it("scales reference values by matching unit and keeps unknown food visible", () => {
  const pasta = { food: "spaghetti", unit: "g", qty: 100 } as const;

  expect(nutritionOf([pasta, { ...pasta, unit: "ml" }])).toMatchObject({
    nutrition: { kcal: 371, source: "partial estimate using food references" },
    missingLabels: ["spaghetti"],
  });
  expect(nutritionOf([{ food: "uova", unit: "pc", qty: 2 }])).toMatchObject({
    nutrition: { kcal: 143, protein: 12.56 },
  });
});

it("checks reference coverage and calorie consistency for every catalog serving", () => {
  const recipes = [...starter, ...additions];

  expect(new Set(Arr.map(recipes, (r) => r.id)).size).toEqual(20);
  expect(new Set(Arr.map(references, (r) => r.food + "/" + r.unit)).size).toEqual(
    references.length,
  );

  for (const recipe of recipes) {
    const { nutrition, missingLabels } = nutritionOf(recipe.ingredients);

    expect(missingLabels, recipe.id).toBeUndefined();
    assert.isDefined(nutrition, recipe.id);

    const energy = 4 * (nutrition.protein + nutrition.carbs) + 9 * nutrition.fat;

    expect(Math.abs(nutrition.kcal - energy), recipe.id).toBeLessThan(nutrition.kcal * 0.05);
  }
});

it("ranks cookable meals by the remaining macros and withholds projections on incomplete days", () => {
  const target = { kcal: 1000, protein: 40, carbs: 140, fat: 20 };

  const recipes = Arr.filter(starter, (r) => r.id === "cacio" || r.id === "frittata");

  const kitchen: K.State = {
    ...state,
    recipes,
    lots: Arr.flatMap(recipes, (r) =>
      Arr.map(r.ingredients, (i) => ({ ...lot, ...i, id: i.food })),
    ),
    targets: [{ effectiveFrom: day, target }],
  };

  const first = options(kitchen, { day, minutes: 40 });
  expect(first.choices[0]?.id).toBe("cacio");

  const lowCarbs = options(
    {
      ...kitchen,
      targets: [{ effectiveFrom: day, target: { ...target, carbs: 40 } }],
    },
    { day, minutes: 40 },
  );

  expect(lowCarbs.choices[0]?.id).toBe("frittata");

  const partial = options(
    {
      ...kitchen,
      meals: [
        {
          id: "snack",
          day,
          title: "Snack",
          external: false,
          ingredients: [],
          missingLabels: ["mystery"],
          logs: [{ day, id: "snack", percent: 100, by: "me" }],
        },
      ],
    },
    { day, minutes: 40 },
  );

  expect(partial.unmeasured).toEqual(["snack"]);
  expect(partial.plan?.target).toEqual(target);
  expect(partial.plan?.remaining).toBeUndefined();
  expect(partial.choices[0]?.remainingAfter).toBeUndefined();
});

it("prefers an expiring lot over a half-gram protein improvement within the calorie budget", () => {
  const target = { kcal: 500, protein: 30, carbs: 60, fat: 20 };

  const nutrition = { kcal: 300, protein: 25, carbs: 30, fat: 9, source: "label" };

  const lots = [
    { ...lot, id: "later", food: "later", nutrition: { ...nutrition, protein: 25.5 }, qty: 100 },
    { ...lot, id: "soon", food: "soon", nutrition, qty: 100, expires: "2026-12-13" },
  ];

  const recipes = Arr.map(lots, ({ id, food, unit, qty }) => ({
    id,
    title: food,
    minutes: 10,
    rating: 7,
    source: "https://ricette.giallozafferano.it/Frittata-di-patate.html",
    ingredients: [{ food, unit, qty }] as const,
  }));

  const kitchen = { ...state, lots, recipes, targets: [{ effectiveFrom: day, target }] };

  const ranked = options(kitchen, { day, minutes: 10 });
  expect(ranked.choices[0]).toMatchObject({ id: "soon", urgent: ["soon"] });
});

it("validates the opt-in gram seed and keeps its rows out of default kitchens", () => {
  S.asserts(S.Array(K.Food), seed);

  const keys = new Set(Arr.map(seed, (entry) => entry.food));

  expect(keys.size).toEqual(seed.length);

  for (const entry of seed) {
    expect(entry.per100g.source).toMatch(
      /^https:\/\/(alimentinutrizione\.it\/tabelle-nutrizionali\/\d+|fdc\.nal\.usda\.gov\/food-details\/\d+\/nutrients)$/,
    );
    expect(Arr.some(references, (r) => r.food === entry.food && r.unit === "g")).toBe(false);
  }

  for (const key of [
    "speck",
    "vongole",
    "melanzane",
    "champignon",
    "salmone",
    "orata",
    "manzo",
    "provola",
    "prosciutto-cotto",
    "avocado",
  ]) {
    expect(keys.has(key)).toBe(true);
  }

  // CREA 005000 reports available carbohydrate separately from fibre.
  expect(seed).toContainEqual(
    expect.objectContaining({
      food: "aglio",
      per100g: {
        kcal: 53,
        protein: 8.4,
        carbs: 1,
        fat: 0.8,
        source: "https://alimentinutrizione.it/tabelle-nutrizionali/005000",
      },
    }),
  );

  const sample = Arr.getUnsafe(seed, 0);

  expect(S.is(K.Food)({ ...sample, per100g: { ...sample.per100g, source: " " } })).toBe(false);
  expect(S.is(K.Food)({ ...sample, per100g: { ...sample.per100g, fat: 101 } })).toBe(false);
});
