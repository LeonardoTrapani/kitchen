import * as Arr from "effect/Array";
import { it } from "@effect/vitest";
import type * as S from "effect/Schema";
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

it.layer(local, { buildPerTest: true, excludeTestServices: true })("Kitchen MCP", (it) => {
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
      const repeat = yield* call({ ...dinner, as: "coach" });
      expect(repeat).toEqual(cooked);
      const other = yield* call({ ...dinner, as: "coach", commandId: "duplicate" });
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
        items: [item, { ...item, food: "latte" }],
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
      expect(missing).toMatchObject(success({ missing: [{ food: "latte", buy: 500 }] }));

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
        food: "rice",
        unit: "g",
        qty: 100,
      };

      yield* call({ name: intake.name, input: { lots: [plain, ...intake.input.lots] } });

      const dish = {
        ...dinner.input,
        recipe: "cacio",
        ingredients: [item, { food: "rice", unit: "g", qty: 100 }],
      };

      const result = yield* call({ ...dinner, input: dish });
      expect(result).toMatchObject(success({ reply: { missingLabels: ["rice"] } }));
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
});
