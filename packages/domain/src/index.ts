import * as D from "@alchemy.run/domain";
import * as K from "@kitchen/contracts";
import * as S from "effect/Schema";
import * as Layer from "effect/Layer";
import * as Effect from "effect/Effect";
import * as Arr from "effect/Array";
import { Kitchen } from "./Kitchen.ts";
import {
  householdPlan,
  isFood,
  unmatched,
  daily,
  expired,
  remaining,
  shortages,
  options,
  nutritionOf,
  breakdown,
  foodTable,
} from "./planning.ts";

const date = { day: K.Day };

const revision = { revision: S.Int };

const differences = S.Array(
  S.Union([
    S.Struct({ ...K.Quantity.fields, qty: S.Int }),
    S.Struct({ ...K.Household.fields, qty: S.Int }),
  ]),
);

const History = S.Struct({
  closedOrders: S.Array(
    S.Struct({
      ...K.ClosedOrder.fields,
      cancelled: S.Boolean,
      missing: differences,
      extra: differences,
    }),
  ),
  lotWaste: S.Array(K.LotWaste),
  portionWaste: S.Array(S.Struct({ ...K.Log.fields, dish: K.Id })),
});

const history = (s: K.State, food?: string) => {
  const matches = (item: K.ShoppingLine) => food === undefined || item.food === food;

  const orders = Arr.filter(
    s.history ?? [],
    (h) => Arr.some(h.order.items, matches) || Arr.some(h.received, matches),
  );

  return {
    closedOrders: Arr.map(orders, (h) => ({
      ...h,
      cancelled: h.received.length === 0,
      missing: unmatched(h.order.items, h.received),
      extra: unmatched(h.received, h.order.items),
    })),
    lotWaste: Arr.filter(s.waste ?? [], matches),
    portionWaste: Arr.flatMap(s.meals, (m) =>
      food === undefined || Arr.some(m.ingredients, matches)
        ? Arr.map(
            Arr.filter(m.logs, (l) => l.by === "waste" && l.percent > 0),
            (l) => ({ ...l, dish: m.id }),
          )
        : [],
    ),
  };
};

class Inventory extends D.Query(
  "Inventory",
  {
    input: { ...date, food: S.optionalKey(K.Id), includeHistory: S.optionalKey(S.Boolean) },
    success: S.Struct({
      ...revision,
      history: S.optionalKey(History),
      lots: S.Array(S.Struct({ ...K.Lot.fields, expired: S.Boolean })),
      orders: S.Array(K.Order),
      leftovers: S.Array(K.Balance),
    }),
  },
  {
    description:
      "Available and expired lots, open carts/orders and leftovers on day YYYY-MM-DD. Optional exact food slug filters lots, orders and dishes. includeHistory adds all recorded closed orders with missing/extra quantities and waste across dates. Absent expiry means unknown. Check estimated lots.",
  },
) {}

class Diary extends D.Query(
  "Diary",
  { input: date, success: S.Struct({ ...revision, ...K.Daily.fields }) },
  {
    description:
      "Intake and active Coach plan for day YYYY-MM-DD. Signed remaining is omitted for incomplete intake. kcal and grams of protein/carbs/fat. Totals cover known amounts only. unmeasured contains log ids. See entries[].dish for SetNutrition and missingLabels for gaps.",
  },
) {}

class GetFoods extends D.Query(
  "GetFoods",
  {
    input: { food: S.optionalKey(K.Id) },
    success: S.Struct({ ...revision, foods: S.Array(K.Reference) }),
  },
  {
    description:
      "Look up nutrition references by exact food slug. Omit food for the full table. Per 100 g/ml or per piece as shown by unit. Includes source, matchedAs and current revision.",
  },
) {}

class GetRecipes extends D.Query(
  "GetRecipes",
  {
    input: { id: S.optionalKey(K.Id) },
    success: S.Struct({
      ...revision,
      recipes: S.Array(
        S.Struct({
          ...K.Recipe.fields,
          nutrition: S.optionalKey(K.Nutrition),
          missingLabels: K.Id.pipe(S.Array, S.optionalKey),
        }),
      ),
      breakdown: S.Struct({
        ...K.Quantity.fields,
        ...K.Match,
        nutrition: S.optionalKey(K.Nutrition),
      }).pipe(S.Array, S.optionalKey),
    }),
  },
  {
    description:
      "Personal serving estimates from food references, independent of stock. Pass id for matched foods, ingredients and source URLs. missingLabels means incomplete. GetCookingOptions prefers actual lot labels.",
  },
) {}

class ShoppingList extends D.Query(
  "ShoppingList",
  {
    input: {
      ...date,
      needs: S.optionalKey(K.ShoppingLines),
      recipes: S.optionalKey(S.NonEmptyArray(K.Id).check(S.isMaxLength(20))),
      neededBy: S.optionalKey(K.Day),
    },
    success: S.Struct({
      ...revision,
      missing: S.Array(K.Shortage),
      household: S.Array(K.HouseholdPlan),
      unknownRecipes: S.Array(K.Id),
      planned: S.Array(K.Id),
    }),
  },
  {
    description:
      "Plan one serving per recipe plus needs. Defaults to three recipes. Use {household,unit:pc,qty} for non-food. missing covers food only. household lists needs and open lines separately, qty requested (zero if omitted), buy deducts carts and orders due by neededBy. Check unknownRecipes.",
  },
) {}

class GetCookingOptions extends D.Query(
  "GetCookingOptions",
  {
    input: {
      ...date,
      minutes: K.Positive,
      avoid: K.Id.pipe(S.Array, S.optionalKey),
      equipment: K.Id.pipe(S.Array, S.optionalKey),
      target: S.optionalKey(K.Target),
      limit: S.optionalKey(K.Positive.check(S.isLessThanOrEqualTo(20))),
    },
    success: S.Struct({
      ...revision,
      choices: S.Array(K.Choice),
      plan: S.optionalKey(K.Plan),
      unmeasured: S.Array(K.Id),
    }),
  },
  {
    description:
      "Chef suggestions use the active Coach plan and diary automatically. remainingAfter is signed for one serving. No projection for incomplete data. missing is a stock gap. Default oven and pan. target is a fallback only without a saved plan.",
  },
) {}

const home = Effect.gen(function* () {
  const kitchen = yield* Kitchen;

  return { read: Effect.suspend(() => kitchen.get("home")) };
});

export const handlers = Layer.mergeAll(
  Inventory.toLayer(
    Effect.gen(function* () {
      const { read } = yield* home;

      return Effect.fn("Inventory")(function* (q) {
        const s = yield* read;

        const lots = Arr.filter(
          s.lots,
          (l) => l.received <= q.day && (q.food === undefined || q.food === l.food),
        );

        const leftovers = Arr.filter(
          s.meals,
          (m) =>
            !m.external &&
            m.day <= q.day &&
            remaining(m) > 0 &&
            (q.food === undefined || Arr.some(m.ingredients, (i) => i.food === q.food)),
        );

        const inventory = {
          revision: s.revision,
          lots: Arr.map(lots, (l) => ({ ...l, expired: expired(l, q.day) })),
          orders: Arr.filter(
            s.orders,
            (o) => q.food === undefined || Arr.some(o.items, (i) => i.food === q.food),
          ),
          leftovers: Arr.map(leftovers, (m) => {
            const row = {
              dish: m.id,
              prepared: m.day,
              expiryUnknown: m.expires === undefined,
              title: m.title,
              remaining: remaining(m),
              expired: expired(m, q.day),
            };

            return m.expires !== undefined ? { ...row, expires: m.expires } : row;
          }),
        };

        return q.includeHistory === true
          ? { ...inventory, history: history(s, q.food) }
          : inventory;
      });
    }),
  ),
  Diary.toLayer(
    Effect.gen(function* () {
      const { read } = yield* home;

      return Effect.fn("Diary")(function* (q) {
        const s = yield* read;

        return { revision: s.revision, ...daily(s, q.day) };
      });
    }),
  ),
  GetFoods.toLayer(
    Effect.gen(function* () {
      const { read } = yield* home;

      return Effect.fn("GetFoods")(function* (q) {
        const s = yield* read;

        return {
          revision: s.revision,
          foods: Arr.filter(foodTable(s), (f) => q.food === undefined || f.food === q.food),
        };
      });
    }),
  ),
  GetRecipes.toLayer(
    Effect.gen(function* () {
      const { read } = yield* home;

      return Effect.fn("GetRecipes")(function* (q) {
        const s = yield* read;

        const table = foodTable(s);
        const matches = Arr.filter(s.recipes, (r) => q.id === undefined || q.id === r.id);

        const result = {
          revision: s.revision,
          recipes: Arr.map(matches, (r) => ({ ...r, ...nutritionOf(r.ingredients, table) })),
        };

        if (q.id === undefined) return result;

        return {
          ...result,
          breakdown: Arr.flatMap(matches, (r) =>
            Arr.map(r.ingredients, (i) => breakdown(i, table)),
          ),
        };
      });
    }),
  ),
  ShoppingList.toLayer(
    Effect.gen(function* () {
      const { read } = yield* home;

      return Effect.fn("ShoppingList")(function* (q) {
        const s = yield* read;

        const defaults = Arr.map(
          Arr.take(
            [...s.recipes].sort((a, b) => b.rating - a.rating),
            3,
          ),
          (r) => r.id,
        );

        const requested = q.recipes ?? (q.needs === undefined ? defaults : []);
        const planned = Arr.flatMap(requested, (id) => Arr.filter(s.recipes, (r) => r.id === id));

        const unknownRecipes = Arr.filter(
          requested,
          (id) => !Arr.some(planned, (r) => r.id === id),
        );

        const extra = q.needs ?? [];

        const items = [...Arr.flatMap(planned, (r) => r.ingredients), ...Arr.filter(extra, isFood)];

        return {
          revision: s.revision,
          planned: Arr.map(planned, (r) => r.id),
          unknownRecipes,
          missing: shortages(s, q.day, items, q.neededBy),
          household: householdPlan(s, extra, q.neededBy),
        };
      });
    }),
  ),
  GetCookingOptions.toLayer(
    Effect.gen(function* () {
      const { read } = yield* home;

      return Effect.fn("GetCookingOptions")(function* (q) {
        const s = yield* read;

        return { revision: s.revision, ...options(s, q) };
      });
    }),
  ),
);

export class KitchenModel extends D.Model("PersonalKitchen", {
  aggregates: [Kitchen],
  queries: [Inventory, Diary, GetFoods, GetRecipes, ShoppingList, GetCookingOptions],
}) {}

const queries = [
  "Inventory",
  "Diary",
  "GetFoods",
  "GetRecipes",
  "ShoppingList",
  "GetCookingOptions",
] as const;

const meals = ["RecordOutsideMeal", "SetPortion", "SetNutrition"] as const;

const commands = [
  ...meals,
  "RecordHomeMeal",
  "UpsertFood",
  "SetLeftoverExpiry",
  "SaveOrder",
  "CancelOrder",
  "ReceiveStock",
  "AdjustLot",
  "SaveRecipe",
  "ImportRecipes",
] as const;

export class KitchenApi extends D.Api("Kitchen", {
  model: KitchenModel,
  commands: [...commands, "SetTargets"],
  queries,
  views: [],
  streams: [],
}) {}

export const chefTools = [...commands, ...queries] as const;

export const coachTools = ["SetTargets", ...meals, ...queries] as const;

export type Tool = (typeof chefTools)[number] | (typeof coachTools)[number];
