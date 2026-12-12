import * as Option from "effect/Option";
import * as D from "@alchemy.run/domain";
import * as S from "effect/Schema";
import * as Arr from "effect/Array";
import * as K from "@kitchen/contracts";
import {
  allocate,
  expired,
  foodTable,
  nutritionOf,
  remaining,
  shortages,
  subtract,
} from "./planning.ts";
import { starter, additions } from "./starter.ts";

class Conflict extends D.Rejection("KitchenConflict", { message: S.String, revision: S.Int }) {}

const reject = (s: K.State, message: string) => new Conflict({ message, revision: s.revision });

const stale = (s: K.State, c: { readonly expectedRevision?: number }) =>
  c.expectedRevision !== undefined && c.expectedRevision !== s.revision;

const retry = (s: K.State) =>
  reject(s, "Stale revision. Read current stock or diary before retrying.");

const base = { rejects: [Conflict], reply: K.Receipt } as const;

const receipt = (s: K.State) => ({ revision: s.revision });

const next = (s: K.State) => ({ ...s, revision: s.revision + 1 });

const replace = <A extends { readonly id: string }>(rows: ReadonlyArray<A>, item: A) => [
  ...Arr.filter(rows, (x) => x.id !== item.id),
  item,
];

class TargetsSet extends D.Event("TargetsSet", K.TargetChange.fields) {}

class SetTargets extends D.Command(
  "SetTargets",
  {
    ...base,
    input: { ...K.TargetChange.fields, expectedRevision: K.Amount },
    events: [TargetsSet],
  },
  {
    description:
      "Coach only. Set the agreed daily kcal and grams of protein, carbs and fat from effectiveFrom (Milan date) until the next change. Null target clears it. Pass Diary revision.",
  },
) {}

class OrderSaved extends D.Event("OrderSaved", { order: K.Order }) {}

class SaveOrder extends D.Command(
  "SaveOrder",
  { ...base, input: { ...K.Change, order: K.Order }, events: [OrderSaved] },
  {
    description:
      "Replace a cart or confirm it as ordered. Use a stable order id. Neither stage adds stock. Use commandId on retries.",
  },
) {}

class OrderClosed extends D.Event("OrderClosed", { id: K.Id }) {}

class LotsReceived extends D.Event("LotsReceived", { lots: S.NonEmptyArray(K.Lot) }) {}

class ReceiveStock extends D.Command(
  "ReceiveStock",
  {
    ...base,
    input: {
      ...K.Change,
      lots: S.NonEmptyArray(K.Lot).check(S.isMaxLength(80)),
      orderId: S.optionalKey(K.Id),
    },
    events: [LotsReceived, OrderClosed],
  },
  {
    description:
      "Record a gift, receipt or actual final delivery in one call. orderId closes the full order even for missing/substituted goods. Use unique lot ids. Nutrition per 100 g/ml or per piece. Dates YYYY-MM-DD. Omit unknown expiry. Empty delivery: CancelOrder. Food ids: lowercase slugs.",
  },
) {}

class CancelOrder extends D.Command(
  "CancelOrder",
  { ...base, input: { ...K.Change, id: K.Id }, events: [OrderClosed] },
  { description: "Remove a cart or cancel an order without receiving any stock." },
) {}

class LotAdjusted extends D.Event("LotAdjusted", K.LotAdjustment) {}

class AdjustLot extends D.Command(
  "AdjustLot",
  {
    ...base,
    input: { ...K.LotAdjustment, expectedRevision: K.Amount },
    events: [LotAdjusted],
  },
  {
    description:
      "For count, others, waste, move or opened, set absolute remaining quantity in the lot unit, zero removes it. No diary impact. Pass expectedRevision from Inventory. Optional fields replace existing values.",
  },
) {}

class RecipeSaved extends D.Event("RecipeSaved", { recipe: K.Recipe }) {}

class ImportRecipes extends D.Command(
  "ImportRecipes",
  { ...base, input: { expectedRevision: K.Amount }, events: [RecipeSaved] },
  {
    description:
      "Import the optional GialloZafferano collection once. Keeps existing recipes and ratings. Pass the revision from GetRecipes. No pantry or diary changes.",
  },
) {}

class SaveRecipe extends D.Command(
  "SaveRecipe",
  { ...base, input: { ...K.Change, recipe: K.Recipe }, events: [RecipeSaved] },
  {
    description:
      "Save or replace a GialloZafferano recipe including source link, quantities for one personal serving, equipment and rating 0–10.",
  },
) {}

class FoodUpserted extends D.Event("FoodUpserted", { entry: K.Food }) {}

class UpsertFood extends D.Command(
  "UpsertFood",
  { ...base, input: { entry: K.Food, expectedRevision: K.Amount }, events: [FoodUpserted] },
  {
    description:
      "Chef only. Add or replace one gram-based reference. Use GetFoods revision, lowercase food slug, matchedAs description and per100g kcal, protein, carbs, fat and source. Lot labels win. Logged meals stay unchanged.",
  },
) {}

class LeftoverExpirySet extends D.Event("LeftoverExpirySet", K.LeftoverExpiry) {}

class SetLeftoverExpiry extends D.Command(
  "SetLeftoverExpiry",
  {
    ...base,
    input: { ...K.LeftoverExpiry, expectedRevision: K.Amount },
    events: [LeftoverExpirySet],
  },
  {
    description:
      "Chef only. Set or correct an existing leftover expiry (inclusive YYYY-MM-DD, null for unknown). Use dish id and current revision from Inventory. Leaves portions and macros unchanged.",
  },
) {}

class MealRecorded extends D.Event("MealRecorded", { dish: K.Dish, used: S.Array(K.Lot) }) {}

class RecordHomeMeal extends D.Command(
  "RecordHomeMeal",
  {
    rejects: [Conflict],
    reply: K.MealReceipt,
    input: {
      ...K.Change,
      id: K.Id,
      day: K.Day,
      title: K.Text,
      recipe: S.optionalKey(K.Id),
      ingredients: S.optionalKey(K.Lines),
      percent: K.Percent,
      expires: S.optionalKey(K.Day),
      nutrition: S.optionalKey(K.Nutrition),
    },
    events: [MealRecorded],
  },
  {
    description:
      "Cook once. Use a shared day-slot-dish id, e.g. 2026-12-12-dinner-pasta. Use recipe id or full raw ingredients (overrides recipe). Consume oldest expiry first. percent eaten by me, 0 for prep. Optional nutrition is for whole dish. First log id equals dish id.",
  },
) {}

class RecordOutsideMeal extends D.Command(
  "RecordOutsideMeal",
  {
    rejects: [Conflict],
    reply: K.MealReceipt,
    input: { ...K.Change, id: K.Id, day: K.Day, title: K.Text, nutrition: K.Nutrition },
    events: [MealRecorded],
  },
  {
    description:
      "Log a meal eaten out, including estimate source, without touching stock. Use a shared day-slot-dish id.",
  },
) {}

class NutritionSet extends D.Event("NutritionSet", { dish: K.Id, nutrition: K.Nutrition }) {}

class SetNutrition extends D.Command(
  "SetNutrition",
  {
    rejects: [Conflict],
    reply: K.MealReceipt,
    input: { dish: K.Id, nutrition: K.Nutrition, expectedRevision: K.Amount },
    events: [NutritionSet],
  },
  {
    description:
      "Replace the full original dish macros with a sourced estimate or measurement. Updates every portion without touching inventory. Use Diary revision.",
  },
) {}

class PortionSet extends D.Event("PortionSet", { dish: K.Id, log: K.Log }) {}

class SetPortion extends D.Command(
  "SetPortion",
  {
    rejects: [Conflict],
    reply: K.MealReceipt,
    input: { ...K.Change, dish: K.Id, log: K.Log },
    events: [PortionSet],
  },
  {
    description:
      "New log id uses leftovers. Reuse an existing log id to correct its absolute percent of the original dish (0 cancels). Only me counts towards macros. Other options are others and waste.",
  },
) {}

const dishReceipt = (s: K.State) => {
  const dish = Arr.getUnsafe(s.meals, s.meals.length - 1);
  const baseRow = { ...receipt(s), dish: dish.id, remaining: dish.external ? 0 : remaining(dish) };

  const row =
    dish.missingLabels === undefined ? baseRow : { ...baseRow, missingLabels: dish.missingLabels };

  return dish.nutrition !== undefined ? { ...row, whole: dish.nutrition } : row;
};

const duplicate = (s: K.State, id: string) =>
  Arr.some(s.meals, (m) => m.id === id || Arr.some(m.logs, (l) => l.id === id));

const logFor = (id: string, day: string, percent: number): K.Log => ({
  id,
  day,
  percent,
  by: "me",
});

const record = (s: K.State, c: RecordHomeMeal) => {
  if (stale(s, c)) return retry(s);

  if (duplicate(s, c.id))
    return reject(s, "Already recorded. Use SetPortion with the original id.");
  const recipe = Option.getOrUndefined(Arr.findFirst(s.recipes, (r) => r.id === c.recipe));

  if (c.recipe !== undefined && recipe === undefined)
    return reject(s, "Unknown recipe. Check GetRecipes.");
  const ingredients = c.ingredients ?? recipe?.ingredients;

  if (ingredients === undefined) return reject(s, "Specify recipe or ingredients.");

  if (expired(c, c.day)) return reject(s, "Expiry before preparation.");
  const missing = shortages(s, c.day, ingredients);

  if (missing.length > 0)
    return reject(
      s,
      "Insufficient usable stock: " +
        Arr.join(
          Arr.map(missing, (x) => x.food + " " + x.qty + x.unit),
          ", ",
        ) +
        ". Reconcile via Inventory.",
    );
  const used = allocate(s, c.day, ingredients);

  const nutrients =
    c.nutrition !== undefined ? { nutrition: c.nutrition } : nutritionOf(used, foodTable(s));

  const dish = K.Dish.make({
    id: c.id,
    title: c.title,
    day: c.day,
    ingredients,
    logs: [logFor(c.id, c.day, c.percent)],
    external: false,
    ...nutrients,
  });

  const dated = c.expires !== undefined ? { ...dish, expires: c.expires } : dish;

  return [
    new MealRecorded({
      dish: c.recipe !== undefined ? { ...dated, recipe: c.recipe } : dated,
      used,
    }),
  ];
};

const portion = (s: K.State, c: SetPortion) => {
  if (stale(s, c)) return retry(s);
  const dish = Option.getOrUndefined(Arr.findFirst(s.meals, (x) => x.id === c.dish));

  if (dish === undefined) return reject(s, "Unknown dish. Check Inventory or Diary.");

  if (!Arr.some(dish.logs, (l) => l.id === c.log.id) && duplicate(s, c.log.id))
    return reject(s, "Log id belongs to a different dish.");

  if (dish.external && c.log.id !== dish.id)
    return reject(s, "Correct the original outside meal log. It has no leftovers.");

  if (c.log.day < dish.day || (c.log.by !== "waste" && expired(dish, c.log.day)))
    return reject(s, "Date outside preparation and expiry window.");

  if (remaining({ ...dish, logs: replace(dish.logs, c.log) }) < 0)
    return reject(s, "Portions exceed 100%. Use the existing log id for a correction.");

  return [new PortionSet({ dish: c.dish, log: c.log })];
};

const adjusted = (l: K.Lot, e: LotAdjusted): K.Lot => {
  const { reason: _reason, _tag, ...changes } = e;

  return { ...l, ...changes };
};

// All dish commands move the affected dish to the end for the compact receipt.
const editDish = (s: K.State, id: string, edit: (dish: K.Dish) => K.Dish) => {
  const dish = Arr.findFirst(s.meals, (m) => m.id === id);

  return Option.match(dish, {
    onNone: () => s,
    onSome: (m) => ({ ...next(s), meals: replace(s.meals, edit(m)) }),
  });
};

const invalidDates = (l: K.Lot) =>
  expired(l, l.received) || (l.opened !== undefined && l.opened < l.received);

export class Kitchen extends D.Aggregate("Kitchen", {
  id: S.String,
  state: K.State,
  initial: {
    lots: [],
    orders: [],
    closed: [],
    seenLots: [],
    recipes: starter,
    meals: [],
    revision: 0,
  },
  commands: [
    SetTargets,
    SaveOrder,
    CancelOrder,
    ReceiveStock,
    AdjustLot,
    SaveRecipe,
    ImportRecipes,
    UpsertFood,
    SetLeftoverExpiry,
    RecordHomeMeal,
    RecordOutsideMeal,
    SetPortion,
    SetNutrition,
  ],
  keyOf: () => "home",
  decide: {
    SetTargets: (s, c) =>
      stale(s, c)
        ? retry(s)
        : [new TargetsSet({ effectiveFrom: c.effectiveFrom, target: c.target })],
    SaveOrder: (s, c) => {
      if (stale(s, c)) return retry(s);

      if (s.closed.includes(c.order.id)) return reject(s, "Order closed. Use a new order id.");

      if (
        Arr.some(s.orders, (o) => o.id === c.order.id && o.stage === "ordered") &&
        c.order.stage === "cart"
      )
        return reject(s, "Cancel the confirmed order before creating another cart.");

      return [new OrderSaved({ order: c.order })];
    },
    CancelOrder: (s, c) =>
      stale(s, c)
        ? retry(s)
        : Arr.some(s.orders, (o) => o.id === c.id)
          ? [new OrderClosed({ id: c.id })]
          : reject(s, "No open order with this id."),
    ReceiveStock: (s, c) => {
      if (stale(s, c)) return retry(s);

      if (Arr.findFirst(c.lots, invalidDates).pipe(Option.isSome))
        return reject(s, "Opening or expiry precedes receipt. Check lot dates.");
      const ids = Arr.map(c.lots, (l) => l.id);

      if (Arr.dedupe(ids).length !== ids.length || Arr.some(ids, (id) => s.seenLots.includes(id)))
        return reject(s, "Lot id already received. Use AdjustLot for corrections.");
      const received = new LotsReceived({ lots: c.lots });

      if (c.orderId === undefined) return [received];

      if (!Arr.some(s.orders, (o) => o.id === c.orderId && o.stage === "ordered"))
        return reject(s, "Expected an open confirmed order. Check Inventory before retrying.");

      return [received, new OrderClosed({ id: c.orderId })];
    },
    AdjustLot: (s, c) => {
      if (stale(s, c)) return retry(s);
      const lot = Option.getOrUndefined(Arr.findFirst(s.lots, (x) => x.id === c.id));

      if (lot === undefined) return reject(s, "Unknown or depleted lot. Check Inventory.");

      if (c.reason !== "count" && c.qty > lot.qty)
        return reject(s, "Only a count can increase stock.");
      const { expectedRevision: _version, _tag: _name, ...fields } = c;

      const event = new LotAdjusted(fields);

      if (c.qty > 0 && invalidDates(adjusted(lot, event)))
        return reject(s, "Opening or expiry precedes receipt. Check lot dates.");

      return [event];
    },
    ImportRecipes: (s, c) => {
      if (stale(s, c)) return retry(s);

      const fresh = Arr.filter(additions, (r) => !Arr.some(s.recipes, (x) => x.id === r.id));

      return Arr.map(fresh, (recipe) => new RecipeSaved({ recipe }));
    },
    SaveRecipe: (s, c) => (stale(s, c) ? retry(s) : [new RecipeSaved({ recipe: c.recipe })]),
    UpsertFood: (s, c) => (stale(s, c) ? retry(s) : [new FoodUpserted({ entry: c.entry })]),
    SetLeftoverExpiry: (s, c) => {
      if (stale(s, c)) return retry(s);
      const dish = Option.getOrUndefined(Arr.findFirst(s.meals, (m) => m.id === c.dish));

      if (dish === undefined || dish.external || remaining(dish) === 0)
        return reject(s, "Expected a home dish with leftovers. Check Inventory.");
      const expires = c.expires;

      if (
        expires !== null &&
        (expires < dish.day ||
          Arr.some(dish.logs, (l) => l.percent > 0 && l.by !== "waste" && l.day > expires))
      )
        return reject(s, "Expiry precedes preparation or a recorded serving.");

      return [new LeftoverExpirySet({ dish: c.dish, expires })];
    },
    RecordHomeMeal: record,
    RecordOutsideMeal: (s, c) => {
      if (stale(s, c)) return retry(s);

      if (duplicate(s, c.id)) return reject(s, "Already recorded. Use SetPortion.");

      return [
        new MealRecorded({
          dish: {
            id: c.id,
            title: c.title,
            day: c.day,
            nutrition: c.nutrition,
            external: true,
            logs: [logFor(c.id, c.day, 100)],
            ingredients: [],
          },
          used: [],
        }),
      ];
    },
    SetNutrition: (s, c) => {
      if (stale(s, c)) return retry(s);

      if (!Arr.some(s.meals, (m) => m.id === c.dish))
        return reject(s, "Unknown dish. Check Diary.");

      return [new NutritionSet({ dish: c.dish, nutrition: c.nutrition })];
    },
    SetPortion: portion,
  },
  evolve: {
    TargetsSet: (s, e) => ({
      ...next(s),
      targets: [
        ...Arr.filter(s.targets ?? [], (t) => t.effectiveFrom !== e.effectiveFrom),
        { effectiveFrom: e.effectiveFrom, target: e.target },
      ],
    }),
    OrderSaved: (s, e) => ({ ...next(s), orders: replace(s.orders, e.order) }),
    OrderClosed: (s, e) => ({
      ...next(s),
      orders: Arr.filter(s.orders, (x) => x.id !== e.id),
      closed: [...s.closed, e.id],
    }),
    LotsReceived: (s, e) => ({
      ...next(s),
      lots: [...s.lots, ...e.lots],
      seenLots: [...s.seenLots, ...Arr.map(e.lots, (l) => l.id)],
    }),
    LotAdjusted: (s, e) => ({
      ...next(s),
      lots: Arr.flatMap(s.lots, (l) => (l.id !== e.id ? [l] : e.qty > 0 ? [adjusted(l, e)] : [])),
    }),
    RecipeSaved: (s, e) => ({ ...next(s), recipes: replace(s.recipes, e.recipe) }),
    FoodUpserted: (s, e) => ({
      ...next(s),
      foods: [...Arr.filter(s.foods ?? [], (f) => f.food !== e.entry.food), e.entry],
    }),
    LeftoverExpirySet: (s, e) =>
      editDish(s, e.dish, (m) => {
        const { expires: _old, ...dish } = m;

        return e.expires === null ? dish : { ...dish, expires: e.expires };
      }),
    MealRecorded: (s, e) => ({
      ...next(s),
      lots: subtract(s, e.used),
      meals: [...s.meals, e.dish],
    }),
    PortionSet: (s, e) => editDish(s, e.dish, (m) => ({ ...m, logs: replace(m.logs, e.log) })),
    NutritionSet: (s, e) =>
      editDish(s, e.dish, (m) => {
        const { missingLabels: _missing, ...dish } = m;

        return { ...dish, nutrition: e.nutrition };
      }),
  },
  reply: {
    SetTargets: receipt,
    SaveOrder: receipt,
    CancelOrder: receipt,
    ReceiveStock: receipt,
    AdjustLot: receipt,
    SaveRecipe: receipt,
    ImportRecipes: receipt,
    UpsertFood: receipt,
    SetLeftoverExpiry: receipt,
    RecordHomeMeal: dishReceipt,
    RecordOutsideMeal: dishReceipt,
    SetPortion: dishReceipt,
    SetNutrition: dishReceipt,
  },
}) {}
