import * as Arr from "effect/Array";
import { it } from "@effect/vitest";
import * as S from "effect/Schema";
import { expect } from "vite-plus/test";
import * as Effect from "effect/Effect";
import { call, local } from "./client.ts";

const day = "2026-12-12";

const item = { food: "spaghetti", unit: "g", qty: 500 };

const intake = {
  name: "Kitchen_ReceiveStock_send",
  commandId: "receipt-1",
  input: {
    lots: [
      {
        ...item,
        id: "s",
        place: "pantry",
        received: day,
        nutrition: { kcal: 356, protein: 14.5, carbs: 69.5, fat: 1.6, source: "label" },
      },
      {
        ...item,
        id: "p",
        food: "pecorino",
        qty: 100,
        place: "fridge",
        expires: "2026-12-13",
        received: day,
        nutrition: { kcal: 409, protein: 26, carbs: 1.8, fat: 33.1, source: "CREA" },
      },
    ],
  },
};

const dinner = {
  name: "Kitchen_RecordHomeMeal_send",
  commandId: "home-1",
  input: { id: "dinner", recipe: "cacio", day, title: "Cacio e pepe", percent: 50 },
};

const inventory = { name: "Kitchen_Inventory_ask", input: { day } };

const diary = { name: "Kitchen_Diary_ask", input: { day }, as: "coach" } as const;

const success = (content: S.JsonObject) => ({
  status: 200,
  body: { result: { structuredContent: content } },
});

const conflict = { body: { result: { isError: true } } };

const errorText = (part: string) => ({
  body: { result: { isError: true, content: [{ text: expect.stringContaining(part) }] } },
});

const rejected = (code: string) =>
  errorText('"code":"' + code + '","message":"Nothing was written.');

const paper = { household: "scottex", unit: "pc", qty: 1 };

const shopping = "Kitchen_ShoppingList_ask";

const hasContent = S.is(S.Struct({ result: S.Struct({ structuredContent: S.JsonObject }) }));

const content = (body: S.Json) => {
  if (!hasContent(body)) return expect.fail("Expected MCP structuredContent");

  return body.result.structuredContent;
};

it.layer(local, { buildPerTest: true, excludeTestServices: true })("Kitchen MCP", (it) => {
  it.effect("lists household needs, open carts and delayed orders separately for both roles", () =>
    Effect.gen(function* () {
      const cart = { id: "cart", stage: "cart", eta: day, items: [paper, paper] };

      const save = {
        name: "Kitchen_SaveOrder_send",
        commandId: "paper-cart",
        input: { order: cart, expectedRevision: 0 },
      };

      yield* call(save);
      const replay = yield* call(save);
      expect(replay).toMatchObject(success({ reply: { revision: 1 } }));
      const open = yield* call({ name: shopping, input: { day }, as: "coach" });
      expect(open).toMatchObject(
        success({ household: [{ household: "scottex", qty: 0, cart: 2, buy: 0 }] }),
      );

      const ordered = { ...cart, stage: "ordered", eta: "2026-12-14" };
      yield* call({ name: save.name, input: { order: ordered, expectedRevision: 1 } });
      const needs = [paper, { ...paper, qty: 2 }];
      const early = yield* call({ name: shopping, input: { day, needs, neededBy: day } });
      expect(early).toMatchObject(
        success({ planned: [], missing: [], household: [{ qty: 3, later: 2, cart: 0, buy: 3 }] }),
      );
      const due = yield* call({ name: shopping, input: { day, needs } });
      expect(due).toMatchObject(success({ household: [{ qty: 3, incoming: 2, buy: 1 }] }));
    }),
  );

  it.effect(
    "receives household goods into history only and keeps nutrition and cooking unchanged",
    () =>
      Effect.gen(function* () {
        const order = {
          id: "supplies",
          stage: "ordered",
          eta: day,
          items: [paper, { ...paper, household: "uova" }],
        };

        const options = { name: "Kitchen_GetCookingOptions_ask", input: { day, minutes: 60 } };
        const recipes = { name: "Kitchen_GetRecipes_ask", input: { id: "cacio" } };

        yield* call(intake);
        yield* call(dinner);
        const baseline = yield* call(options);
        const before = yield* call(recipes);
        const meals = yield* call(diary);
        yield* call({ name: "Kitchen_SaveOrder_send", input: { order } });
        const during = yield* call(options);
        expect(content(during.body)).toEqual({
          ...content(baseline.body),
          revision: 3,
        });

        const eggs = yield* call({
          name: shopping,
          input: { day, needs: [{ food: "uova", unit: "pc", qty: 1 }] },
        });

        expect(eggs).toMatchObject(success({ missing: [{ food: "uova", incoming: 0, buy: 1 }] }));

        const receive = {
          name: intake.name,
          commandId: "supplies-receipt",
          input: { orderId: order.id, lots: [paper], expectedRevision: 3 },
        };

        const withLot = yield* call({
          name: intake.name,
          input: { orderId: order.id, lots: [{ ...paper, id: "fake-lot", received: day }] },
        });

        expect(withLot).toMatchObject(errorText("Invalid parameters"));

        yield* call(receive);
        const repeated = yield* call(receive);
        expect(repeated).toMatchObject(success({ reply: { revision: 4 } }));
        const history = yield* call({ ...inventory, input: { day, includeHistory: true } });
        expect(history).toMatchObject(
          success({
            orders: [],
            lots: [
              { id: "s", qty: 320 },
              { id: "p", qty: 50 },
            ],
            history: {
              closedOrders: [
                {
                  cancelled: false,
                  received: [paper],
                  missing: [{ household: "uova", qty: 1 }],
                  extra: [],
                },
              ],
            },
          }),
        );
        const after = yield* call(diary);
        expect(content(after.body)).toEqual({
          ...content(meals.body),
          revision: 4,
        });
        const unchanged = yield* call(recipes);
        expect(content(unchanged.body)).toEqual({
          ...content(before.body),
          revision: 4,
        });
        const foods = yield* call({ name: "Kitchen_GetFoods_ask", input: { food: "scottex" } });
        expect(foods).toMatchObject(success({ foods: [] }));
        const list = yield* call({ name: shopping, input: { day } });
        expect(list).toMatchObject(success({ household: [] }));
      }),
  );

  it.effect("receives mixed deliveries atomically, tracking only food lots", () =>
    Effect.gen(function* () {
      const order = { id: "mixed", stage: "ordered", eta: day, items: [item, paper, paper] };
      yield* call({ name: "Kitchen_SaveOrder_send", input: { order } });
      const sponge = { ...paper, household: "sponge" };
      const lots = [paper, sponge, ...intake.input.lots];

      const bad = yield* call({
        name: intake.name,
        input: {
          orderId: order.id,
          lots: [
            ...lots,
            { ...item, food: "spagheti", id: "typo", received: day, place: "pantry" },
          ],
        },
      });

      expect(bad).toMatchObject(rejected("unknown_food"));
      const prior = yield* call(inventory);
      expect(prior).toMatchObject(success({ revision: 1, lots: [], orders: [order] }));
      yield* call({ name: intake.name, input: { orderId: order.id, lots, expectedRevision: 1 } });
      const stock = yield* call({ ...inventory, input: { day, includeHistory: true } });
      expect(stock).toMatchObject(
        success({
          revision: 3,
          lots: intake.input.lots,
          orders: [],
          history: {
            closedOrders: [{ missing: [paper], extra: [{ food: "pecorino", qty: 100 }, sponge] }],
          },
        }),
      );
      const result = yield* call(dinner);
      expect(result).toMatchObject(success({ reply: { whole: { kcal: 845.3 } } }));
    }),
  );

  it.effect("rejects food typos, ambiguous items and household ingredients without writing", () =>
    Effect.gen(function* () {
      const save = "Kitchen_SaveOrder_send";

      const order = {
        id: "bad",
        stage: "cart",
        eta: day,
        items: [paper, { ...item, food: "spagheti" }],
      };

      const bad = yield* call({ name: save, input: { order } });
      expect(bad).toMatchObject(rejected("unknown_food"));

      const both = yield* call({
        name: save,
        input: { order: { ...order, items: [{ ...paper, food: "uova" }] } },
      });

      expect(both).toMatchObject(conflict);

      const standalone = yield* call({
        name: intake.name,
        input: { lots: [paper, ...intake.input.lots] },
      });

      expect(standalone).toMatchObject(rejected("invalid_change"));
      const ingredients = [item, paper];

      const recipe = {
        id: "bad",
        title: "Test",
        source: "https://ricette.giallozafferano.it/test",
        minutes: 5,
        rating: 5,
        ingredients,
      };

      const saved = yield* call({ name: "Kitchen_SaveRecipe_send", input: { recipe } });
      expect(saved).toMatchObject(rejected("non_food_item"));
      const cooked = yield* call({ ...dinner, input: { ...dinner.input, ingredients } });
      expect(cooked).toMatchObject(rejected("non_food_item"));
      const stock = yield* call(inventory);
      expect(stock).toMatchObject(success({ revision: 0, orders: [], lots: [] }));
    }),
  );

  it.effect("rejects unknown food before any stock, order, recipe or meal is written", () =>
    Effect.gen(function* () {
      const bad = { ...item, food: "mystery" };
      const ingredients = [item, bad];

      const recipe = {
        id: "example",
        title: "Test",
        source: "https://ricette.giallozafferano.it/test",
        rating: 5,
        minutes: 5,
        ingredients,
      };

      const received = yield* call({
        name: intake.name,
        input: {
          lots: [
            ...intake.input.lots,
            {
              ...bad,
              id: "x",
              received: day,
              place: "fridge",
              nutrition: { kcal: 1, protein: 1, carbs: 1, fat: 1, source: "label" },
            },
          ],
        },
      });

      const order = yield* call({
        name: "Kitchen_SaveOrder_send",
        input: { order: { id: "cart", stage: "cart", eta: day, items: ingredients } },
      });

      const saved = yield* call({ name: "Kitchen_SaveRecipe_send", input: { recipe } });
      const cooked = yield* call({ name: dinner.name, input: { ...dinner.input, ingredients } });

      for (const result of [received, order, saved, cooked]) {
        expect(result).toMatchObject(rejected("unknown_food"));
        expect(result).toMatchObject(
          errorText("mystery. Check GetFoods or ask Chef to use UpsertFood"),
        );
      }

      const invalid = yield* call({
        name: "Kitchen_SaveRecipe_send",
        input: { recipe: { ...recipe, ingredients: [item], source: "https://example.org" } },
      });

      expect(invalid).toMatchObject(rejected("unsupported_recipe_source"));
      const stock = yield* call(inventory);
      expect(stock).toMatchObject(success({ revision: 0, lots: [], orders: [] }));
    }),
  );

  it.effect("returns actionable reasons with no state changes on rejected writes", () =>
    Effect.gen(function* () {
      yield* call(intake);

      const stale = yield* call({
        name: dinner.name,
        input: { ...dinner.input, expectedRevision: 0 },
      });

      expect(stale).toMatchObject(rejected("revision_conflict"));
      expect(stale).toMatchObject(errorText('"currentRevision":1'));
      const duplicate = yield* call({ name: intake.name, input: intake.input });
      expect(duplicate).toMatchObject(rejected("duplicate_id"));
      const reused = yield* call({ ...dinner, commandId: intake.commandId });
      expect(reused).toMatchObject(errorText("CommandIdReused"));

      const shortage = yield* call({
        name: dinner.name,
        input: { ...dinner.input, ingredients: [item, item] },
      });

      expect(shortage).toMatchObject(rejected("insufficient_stock"));
      expect(shortage).toMatchObject(errorText("spaghetti 500g"));

      const expired = yield* call({
        name: dinner.name,
        input: { ...dinner.input, day: "2026-12-14" },
      });

      expect(expired).toMatchObject(rejected("lot_expired"));
      const over = yield* call({ name: dinner.name, input: { ...dinner.input, percent: 101 } });
      expect(over).toMatchObject(rejected("portion_over_100"));

      const invalid = yield* call({
        name: dinner.name,
        input: { ...dinner.input, recipe: "absent" },
      });

      expect(invalid).toMatchObject(rejected("invalid_change"));
      const stock = yield* call(inventory);
      expect(stock).toMatchObject(success({ revision: 1, lots: [{ qty: 500 }, { qty: 100 }] }));
    }),
  );

  it.effect(
    "keeps delivery differences and waste after cooking, filtering leftovers by ingredient",
    () =>
      Effect.gen(function* () {
        const order = {
          id: "delivery",
          stage: "ordered",
          eta: day,
          items: [item, { ...item, qty: 20 }, { ...item, food: "pollo" }],
        };

        yield* call({ name: "Kitchen_SaveOrder_send", input: { order } });
        yield* call({ ...intake, input: { orderId: order.id, ...intake.input } });
        yield* call(dinner);
        yield* call({
          name: "Kitchen_AdjustLot_send",
          input: { expectedRevision: 4, id: "s", reason: "waste", qty: 300 },
        });
        const waste = { dish: "dinner", log: { id: "discarded", day, by: "waste", percent: 51 } };
        const excess = yield* call({ name: "Kitchen_SetPortion_send", input: waste });
        expect(excess).toMatchObject(rejected("portion_over_100"));
        yield* call({
          name: "Kitchen_SetPortion_send",
          input: { ...waste, log: { ...waste.log, percent: 15 } },
        });
        const history = yield* call({ ...inventory, input: { day, includeHistory: true } });
        expect(history).toMatchObject(
          success({
            revision: 6,
            orders: [],
            leftovers: [{ remaining: 35 }],
            history: {
              closedOrders: [
                {
                  revision: 3,
                  cancelled: false,
                  order,
                  received: [
                    { food: "spaghetti", qty: 500 },
                    { food: "pecorino", qty: 100 },
                  ],
                  missing: [
                    { food: "spaghetti", qty: 20 },
                    { food: "pollo", qty: 500 },
                  ],
                  extra: [{ food: "pecorino", qty: 100 }],
                },
              ],
              lotWaste: [{ id: "s", qty: 20, revision: 5 }],
              portionWaste: [{ dish: "dinner", percent: 15 }],
            },
          }),
        );

        const filtered = yield* call({
          ...inventory,
          input: { day, food: "pollo", includeHistory: true },
        });

        expect(filtered).toMatchObject(
          success({
            lots: [],
            leftovers: [],
            history: { closedOrders: [{ order }], lotWaste: [], portionWaste: [] },
          }),
        );
      }),
  );

  it.effect("keeps the tool registries and credentials separate", () =>
    Effect.gen(function* () {
      const refused = yield* call({ ...intake, as: "coach" });
      expect(refused.body).toMatchObject({ error: { code: -32602 } });
      const denied = yield* call({ ...inventory, as: "invalid" });
      expect(denied.status).toEqual(401);
      const stock = yield* call(inventory);
      expect(stock).toMatchObject(success({ revision: 0, lots: [] }));
    }),
  );

  it.effect("applies only Coach's dated plan and projects Chef's dinner after today's intake", () =>
    Effect.gen(function* () {
      const target = { kcal: 2100, protein: 140, carbs: 240, fat: 65 };

      const save = {
        name: "Kitchen_SetTargets_send",
        commandId: "plan-dec",
        input: { effectiveFrom: day, target, expectedRevision: 0 },
      };

      const denied = yield* call(save);
      expect(denied.body).toMatchObject({ error: { code: -32602 } });
      const first = yield* call({ ...save, as: "coach" });
      expect(first).toMatchObject(success({ reply: { revision: 1 } }));
      const stale = yield* call({ ...save, as: "coach", commandId: "stale" });
      expect(stale).toMatchObject(conflict);
      const past = yield* call({ ...diary, input: { day: "2026-12-11" } });
      expect(past.body).not.toHaveProperty("result.structuredContent.plan");

      yield* call(intake);

      yield* call({
        name: "Kitchen_RecordOutsideMeal_send",
        input: {
          day,
          id: "lunch",
          title: "Lunch",
          nutrition: { kcal: 1300, protein: 95, carbs: 145, fat: 37, source: "estimate" },
        },
      });

      const query = {
        name: "Kitchen_GetCookingOptions_ask",
        input: { day, minutes: 25, limit: 1, target: { kcal: 5000, protein: 10 } },
      };

      const choices = yield* call(query);
      expect(choices).toMatchObject(
        success({
          plan: { target, remaining: { kcal: 800, protein: 45, carbs: 95, fat: 28 } },
          choices: [
            { id: "cacio", remainingAfter: { kcal: -45.3, protein: 5.9, carbs: -31, fat: 8.57 } },
          ],
        }),
      );

      const retry = yield* call({ ...save, as: "coach" });
      expect(retry).toEqual(first);

      const clear = yield* call({
        name: save.name,
        as: "coach",
        input: { effectiveFrom: "2026-12-15", target: null, expectedRevision: 3 },
      });

      expect(clear).toMatchObject(success({ reply: { revision: 4 } }));
      const later = yield* call({ ...diary, input: { day: "2026-12-16" } });
      expect(later.body).not.toHaveProperty("result.structuredContent.plan");
      const between = yield* call({ ...diary, input: { day: "2026-12-14" } });
      expect(between).toMatchObject(success({ plan: { target, remaining: target } }));
    }),
  );
  it.effect("shares one meal between agents, retries safely and keeps the remaining portion", () =>
    Effect.gen(function* () {
      yield* call(intake);

      const suggestions = yield* call({
        name: "Kitchen_GetCookingOptions_ask",
        input: { day, minutes: 30, limit: 1 },
      });

      expect(suggestions).toMatchObject(
        success({ choices: [{ id: "cacio", urgent: ["pecorino"], missing: [] }] }),
      );
      const cooked = yield* call(dinner);
      expect(cooked).toMatchObject(success({ reply: { remaining: 50, whole: { kcal: 845.3 } } }));
      const repeat = yield* call(dinner);
      expect(repeat).toEqual(cooked);
      const other = yield* call({ ...dinner, commandId: "duplicate" });
      expect(other).toMatchObject(conflict);
      const first = yield* call(diary);
      expect(first).toMatchObject(success({ totals: { kcal: 422.65, protein: 19.55 } }));

      const adjust = {
        name: "Kitchen_SetPortion_send",
        as: "coach",
        input: { dish: "dinner", log: { id: "dinner", day, percent: 75, by: "me" } },
      } as const;

      const adjusted = yield* call(adjust);
      expect(adjusted).toMatchObject(success({ reply: { remaining: 25 } }));

      const excessive = yield* call({
        ...adjust,
        input: { dish: "dinner", log: { id: "share", day, percent: 30, by: "others" } },
      });

      expect(excessive).toMatchObject(conflict);
      const stock = yield* call(inventory);
      expect(stock).toMatchObject(
        success({ lots: [{ qty: 320 }, { qty: 50 }], leftovers: [{ remaining: 25 }] }),
      );
      const tomorrow = "2026-12-13";
      yield* call({
        ...adjust,
        input: { dish: "dinner", log: { id: "lunch", day: tomorrow, percent: 25, by: "me" } },
      });
      const consumed = yield* call({ ...diary, input: { day: tomorrow } });
      expect(consumed).toMatchObject(success({ totals: { kcal: 211.33 } }));
    }),
  );

  it.effect("distinguishes confirmed, missing and delivered items and refuses stale counts", () =>
    Effect.gen(function* () {
      const order = {
        id: "shop",
        stage: "ordered",
        eta: day,
        items: [item, { ...item, food: "burro" }],
      };

      yield* call({ name: "Kitchen_SaveOrder_send", input: { order } });
      const list = { name: "Kitchen_ShoppingList_ask", input: { day, needs: order.items } };
      const pending = yield* call(list);
      expect(pending).toMatchObject(
        success({
          missing: [
            { incoming: 500, buy: 0 },
            { incoming: 500, buy: 0 },
          ],
        }),
      );
      const received = yield* call({ ...intake, input: { orderId: "shop", ...intake.input } });
      expect(received).toMatchObject(success({ reply: { revision: 3 } }));
      const missing = yield* call(list);
      expect(missing).toMatchObject(success({ missing: [{ food: "burro", buy: 500 }] }));

      const stale = yield* call({
        name: "Kitchen_AdjustLot_send",
        input: { id: "s", qty: 0, expectedRevision: 1, reason: "others" },
      });

      expect(stale).toMatchObject(conflict);
      const stock = yield* call(inventory);
      expect(stock).toMatchObject(success({ lots: [{ qty: 500 }, { qty: 100 }], orders: [] }));
    }),
  );

  it.effect("keeps measured nutrition and allows a full-dish estimate later", () =>
    Effect.gen(function* () {
      const plain = {
        id: "plain",
        place: "pantry",
        received: day,
        food: "aglio",
        unit: "g",
        qty: 100,
      };

      yield* call({ name: intake.name, input: { lots: [plain, ...intake.input.lots] } });

      const dish = {
        ...dinner.input,
        recipe: "cacio",
        ingredients: [item, { food: "aglio", unit: "g", qty: 100 }],
      };

      const result = yield* call({ ...dinner, input: dish });
      expect(result).toMatchObject(success({ reply: { missingLabels: ["aglio"] } }));
      const partial = yield* call(diary);
      expect(partial).toMatchObject(success({ unmeasured: ["dinner"], totals: { kcal: 890 } }));
      yield* call({
        name: "Kitchen_SetNutrition_send",
        as: "coach",
        input: {
          dish: "dinner",
          expectedRevision: 2,
          nutrition: { kcal: 2100, protein: 82, carbs: 410, fat: 10, source: "estimate" },
        },
      });
      const updated = yield* call(diary);
      expect(updated).toMatchObject(success({ unmeasured: [], totals: { kcal: 1050 } }));
      const stock = yield* call(inventory);
      expect(stock).toMatchObject(success({ lots: [{ id: "p", qty: 100 }] }));
    }),
  );
  it.effect("separates arrival dates from availability", () =>
    Effect.gen(function* () {
      const lot = { ...item, id: "s", place: "pantry", received: "2026-12-15" };
      const bad = yield* call({ name: intake.name, input: { lots: [{ ...lot, opened: day }] } });
      expect(bad).toMatchObject(conflict);
      yield* call({ name: intake.name, input: { lots: [lot] } });
      const stock = yield* call(inventory);
      expect(stock).toMatchObject(success({ lots: [] }));
      yield* call({
        name: "Kitchen_SaveOrder_send",
        input: { order: { id: "next", stage: "ordered", eta: "2026-12-18", items: [item] } },
      });

      const list = yield* call({
        name: "Kitchen_ShoppingList_ask",
        input: { day, neededBy: day, needs: [item] },
      });

      expect(list).toMatchObject(success({ missing: [{ incoming: 0, later: 500, buy: 500 }] }));
    }),
  );
  it.effect("combines the ingredients of two dinners and flags unknown recipes", () =>
    Effect.gen(function* () {
      const result = yield* call({
        name: "Kitchen_ShoppingList_ask",
        input: { day, recipes: ["cacio", "carbonara", "unknown"] },
      });

      expect(result).toMatchObject(
        success({
          planned: ["cacio", "carbonara"],
          unknownRecipes: ["unknown"],
          missing: [
            { food: "spaghetti", buy: 360 },
            { food: "pecorino", buy: 75 },
            { food: "guanciale", buy: 50 },
            { food: "uova", buy: 2 },
          ],
        }),
      );
    }),
  );
  it.effect(
    "imports additions without replacing personal recipes or exposing imports to Coach",
    () =>
      Effect.gen(function* () {
        const batch = {
          name: "Kitchen_ImportRecipes_send",
          input: { expectedRevision: 1 },
          commandId: "import",
        };

        const denied = yield* call({ ...batch, as: "coach" });
        expect(denied.body).toMatchObject({ error: { code: -32602 } });

        const recipe = {
          id: "curry",
          title: "My curry",
          minutes: 25,
          rating: 10,
          source: "https://ricette.giallozafferano.it/Straccetti-di-pollo-al-curry.html",
          ingredients: [item],
        };

        yield* call({ name: "Kitchen_SaveRecipe_send", input: { recipe } });
        const first = yield* call(batch);
        expect(first).toMatchObject(success({ reply: { revision: 10 } }));
        const retry = yield* call(batch);
        expect(retry).toEqual(first);

        const again = yield* call({ ...batch, commandId: "next", input: { expectedRevision: 10 } });
        expect(again).toMatchObject(success({ reply: { revision: 10 } }));

        const mine = yield* call({ name: "Kitchen_GetRecipes_ask", input: { id: "curry" } });
        expect(mine).toMatchObject(success({ recipes: [{ title: "My curry", rating: 10 }] }));
      }),
  );
  it.effect(
    "shows the serving before shopping, then uses the same label and reference mix for cooking and intake",
    () =>
      Effect.gen(function* () {
        const recipe = yield* call({ name: "Kitchen_GetRecipes_ask", input: { id: "cacio" } });
        expect(recipe).toMatchObject(
          success({
            recipes: [{ nutrition: { kcal: 869.3, protein: 36.72 } }],
            breakdown: [
              { nutrition: { kcal: 667.8 } },
              { matchedAs: "Pinna Pecorino Romano DOP", nutrition: { kcal: 201.5 } },
            ],
          }),
        );

        const cheese = {
          ...item,
          id: "p",
          food: "pecorino",
          qty: 50,
          received: day,
          place: "fridge",
        };

        yield* call({
          name: intake.name,
          input: { lots: [...Arr.take(intake.input.lots, 1), cheese] },
        });

        const choices = yield* call({
          name: "Kitchen_GetCookingOptions_ask",
          input: { day, minutes: 22, limit: 1 },
        });

        expect(choices).toMatchObject(
          success({ choices: [{ id: "cacio", nutrition: { kcal: 842.3 } }] }),
        );
        const cooked = yield* call(dinner);
        expect(cooked).toMatchObject(
          success({
            reply: {
              whole: { kcal: 842.3, source: "estimate using lot data and food references" },
            },
          }),
        );
        const logged = yield* call(diary);
        expect(logged).toMatchObject(success({ totals: { kcal: 421.15 }, unmeasured: [] }));
      }),
  );
  it.effect("rejects inflated moves while allowing a fresh count", () =>
    Effect.gen(function* () {
      yield* call(intake);

      const action = {
        name: "Kitchen_AdjustLot_send",
        input: { expectedRevision: 1, id: "s", reason: "move", place: "pantry", qty: 600 },
      };

      const move = yield* call(action);
      expect(move).toMatchObject(conflict);
      const count = yield* call({ ...action, input: { ...action.input, reason: "count" } });
      expect(count).toMatchObject(success({ reply: { revision: 2 } }));
    }),
  );
  it.effect("denies home cooking and reference or expiry changes on the Coach route", () =>
    Effect.gen(function* () {
      yield* call(intake);

      const tools = yield* call({ name: "list", as: "coach" });

      const chefOnly = [
        "Kitchen_RecordHomeMeal_send",
        "Kitchen_UpsertFood_send",
        "Kitchen_SetLeftoverExpiry_send",
      ];

      const replies = yield* Effect.forEach(
        chefOnly,
        (name) => call({ ...dinner, name, as: "coach" }),
        { concurrency: 1 },
      );

      for (const name of chefOnly) {
        expect(tools).not.toMatchObject({
          body: { result: { tools: expect.arrayContaining([expect.objectContaining({ name })]) } },
        });
      }

      for (const denied of replies) {
        expect(denied).toMatchObject({ body: { error: { code: -32602 } } });
      }

      const stock = yield* call(inventory);

      expect(stock).toMatchObject(success({ revision: 1, lots: [{ qty: 500 }, { qty: 100 }] }));

      const outside = yield* call({
        name: "Kitchen_RecordOutsideMeal_send",
        as: "coach",
        input: {
          id: "outside",
          title: "Snack",
          day,
          nutrition: { kcal: 100, protein: 10, carbs: 15, fat: 0, source: "label" },
        },
      });

      expect(outside).toMatchObject(success({ reply: { revision: 2 } }));
      const after = yield* call(inventory);

      expect(after).toMatchObject(success({ lots: [{ qty: 500 }, { qty: 100 }] }));
    }),
  );
  it.effect(
    "upserts a gram reference, preserving cooked totals, stock labels and idempotency",
    () =>
      Effect.gen(function* () {
        const entry = {
          food: "pecorino",
          matchedAs: "Test cheese",
          per100g: { kcal: 300, protein: 20, carbs: 1, fat: 24, source: "sample label" },
        };

        const action = {
          name: "Kitchen_UpsertFood_send",
          commandId: "replace",
          input: { expectedRevision: 0, entry },
        };

        const saved = yield* call(action);

        expect(saved).toMatchObject(success({ reply: { revision: 1 } }));

        const lookup = yield* call({
          name: "Kitchen_GetFoods_ask",
          as: "coach",
          input: { food: "pecorino" },
        });

        expect(lookup).toMatchObject(success({ foods: [{ unit: "g", nutrition: entry.per100g }] }));
        const recipe = yield* call({ name: "Kitchen_GetRecipes_ask", input: { id: "cacio" } });

        expect(recipe).toMatchObject(success({ recipes: [{ nutrition: { kcal: 817.8 } }] }));
        yield* call({
          name: intake.name,
          input: {
            lots: [
              {
                ...item,
                id: "s",
                place: "pantry",
                received: day,
                nutrition: { kcal: 350, protein: 12, carbs: 70, fat: 1, source: "packet" },
              },
              { id: "p", food: "pecorino", qty: 100, unit: "g", place: "fridge", received: day },
            ],
          },
        });

        const choices = yield* call({
          name: "Kitchen_GetCookingOptions_ask",
          input: { day, minutes: 22, limit: 1 },
        });

        expect(choices).toMatchObject(
          success({ choices: [{ id: "cacio", nutrition: { kcal: 780 } }] }),
        );
        const cooked = yield* call(dinner);

        expect(cooked).toMatchObject(success({ reply: { revision: 3, whole: { kcal: 780 } } }));
        const later = yield* call(action);

        expect(later).toEqual(saved);
        const stale = yield* call({ ...action, commandId: "stale" });

        expect(stale).toMatchObject(conflict);
        const replacement = { ...entry, per100g: { ...entry.per100g, kcal: 320 } };

        yield* call({ name: action.name, input: { expectedRevision: 3, entry: replacement } });
        const frozen = yield* call(diary);

        expect(frozen).toMatchObject(success({ revision: 4, totals: { kcal: 390 } }));
        const updated = yield* call({ name: "Kitchen_GetRecipes_ask", input: { id: "cacio" } });

        expect(updated).toMatchObject(success({ recipes: [{ nutrition: { kcal: 827.8 } }] }));

        const added = yield* call({
          name: action.name,
          input: { expectedRevision: 4, entry: { ...entry, food: "sample" } },
        });

        expect(added).toMatchObject(success({ reply: { revision: 5 } }));
        const newFood = yield* call({ name: "Kitchen_GetFoods_ask", input: { food: "sample" } });

        expect(newFood).toMatchObject(
          success({ foods: [{ food: "sample", nutrition: entry.per100g }] }),
        );
      }),
  );
  it.effect("dates, corrects and clears leftovers without rewriting portions or inventory", () =>
    Effect.gen(function* () {
      yield* call(intake);
      yield* call(dinner);

      const name = "Kitchen_SetLeftoverExpiry_send";

      const set = (expires: string, expectedRevision: number) =>
        call({ name, input: { dish: "dinner", expires, expectedRevision } });

      const tomorrow = "2026-12-13";

      const stale = yield* set(day, 1);

      expect(stale).toMatchObject(conflict);

      const tooEarly = yield* set("2026-12-11", 2);

      expect(tooEarly).toMatchObject(conflict);

      const dated = yield* set(day, 2);

      expect(dated).toMatchObject(success({ reply: { revision: 3 } }));
      const expired = yield* call({ ...inventory, input: { day: tomorrow } });

      expect(expired).toMatchObject(
        success({ leftovers: [{ expired: true, expires: day, remaining: 50 }] }),
      );

      const portion = {
        name: "Kitchen_SetPortion_send",
        as: "coach",
        input: { dish: "dinner", log: { id: "later", day: tomorrow, percent: 20, by: "me" } },
      } as const;

      const refused = yield* call(portion);

      expect(refused).toMatchObject(conflict);

      const extended = yield* set(tomorrow, 3);

      expect(extended).toMatchObject(success({ reply: { revision: 4 } }));

      const served = yield* call(portion);

      expect(served).toMatchObject(success({ reply: { revision: 5, remaining: 30 } }));

      const retroactive = yield* set(day, 5);

      expect(retroactive).toMatchObject(conflict);

      const unknown = yield* call({
        name,
        input: { dish: "dinner", expires: null, expectedRevision: 5 },
      });

      expect(unknown).toMatchObject(success({ reply: { revision: 6 } }));
      const cleared = yield* call({ ...inventory, input: { day: tomorrow } });

      expect(cleared).toMatchObject(
        success({
          lots: [{ qty: 320 }, { qty: 50 }],
          leftovers: [{ expiryUnknown: true, remaining: 30 }],
        }),
      );

      const logged = yield* call(diary);

      expect(logged).toMatchObject(success({ totals: { kcal: 422.65 } }));
      yield* call({
        ...portion,
        input: { dish: "dinner", log: { ...portion.input.log, percent: 50 } },
      });

      const empty = yield* set(tomorrow, 7);

      expect(empty).toMatchObject(conflict);
    }),
  );
});
