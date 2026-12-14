import { references } from "./starter.ts";
import * as Str from "effect/String";
import * as Option from "effect/Option";
import * as K from "@kitchen/contracts";
import * as Arr from "effect/Array";
import * as Result from "effect/Result";
import * as DateTime from "effect/DateTime";

export const same = (a: K.Quantity, b: Pick<K.Quantity, "food" | "unit">) =>
  a.food === b.food && a.unit === b.unit;

export const sum = (rows: ReadonlyArray<K.Quantity>, item: K.Quantity) =>
  Arr.reduce(rows, 0, (n, x) => (same(x, item) ? n + x.qty : n));

export const expired = (lot: { readonly expires?: string }, day: string) =>
  lot.expires !== undefined && lot.expires < day;

const combine = (items: ReadonlyArray<K.Quantity>) =>
  Arr.map(Arr.dedupeWith(items, same), (x) => ({ food: x.food, unit: x.unit, qty: sum(items, x) }));

export const isFood = (line: K.ShoppingLine): line is K.Quantity => line.food !== undefined;

const householdCounts = (lines: ReadonlyArray<K.ShoppingLine>) => {
  const counts = new Map<string, number>();

  for (const line of lines) {
    if (line.household !== undefined)
      counts.set(line.household, (counts.get(line.household) ?? 0) + line.qty);
  }

  return counts;
};

export const unmatched = (
  expected: ReadonlyArray<K.ShoppingLine>,
  actual: ReadonlyArray<K.ShoppingLine>,
) => {
  const received = Arr.filter(actual, isFood);

  const food = Arr.filterMap(combine(Arr.filter(expected, isFood)), (line) => {
    const qty = line.qty - sum(received, line);

    return qty > 0 ? Result.succeed({ ...line, qty }) : Result.failVoid;
  });

  const delivered = householdCounts(actual);

  const household = Arr.filterMap(householdCounts(expected), ([item, count]) => {
    const qty = count - (delivered.get(item) ?? 0);

    return qty > 0
      ? Result.succeed({ household: item, unit: "pc" as const, qty })
      : Result.failVoid;
  });

  return [...food, ...household];
};

export const householdPlan = (
  s: K.State,
  needs: ReadonlyArray<K.ShoppingLine>,
  neededBy?: string,
) => {
  const requested = householdCounts(needs);

  const totals = (stage: K.Order["stage"], delayed: boolean) =>
    householdCounts(
      Arr.flatMap(s.orders, (order) => {
        const later = neededBy !== undefined && order.eta > neededBy;

        return order.stage === stage && later === delayed ? order.items : [];
      }),
    );

  const carts = totals("cart", false);
  const ordered = totals("ordered", false);
  const late = totals("ordered", true);
  const lateCarts = totals("cart", true);

  const ids = Arr.dedupe([
    ...requested.keys(),
    ...carts.keys(),
    ...ordered.keys(),
    ...late.keys(),
    ...lateCarts.keys(),
  ]);

  return Arr.map(ids, (household) => {
    const qty = requested.get(household) ?? 0;
    const incoming = ordered.get(household) ?? 0;
    const cart = carts.get(household) ?? 0;

    return {
      household,
      unit: "pc" as const,
      qty,
      incoming,
      cart,
      later: late.get(household) ?? 0,
      laterCart: lateCarts.get(household) ?? 0,
      buy: Math.max(0, qty - incoming - cart),
    };
  });
};

const available = (s: K.State, day: string) =>
  Arr.filter(s.lots, (l) => !expired(l, day) && l.received <= day);

export const shortages = (
  s: K.State,
  day: string,
  items: ReadonlyArray<K.Quantity>,
  neededBy?: string,
) => {
  const stock = available(s, day);

  const pending = (stage: K.Order["stage"]) =>
    Arr.flatMap(s.orders, (o) => (o.stage === stage ? Arr.filter(o.items, isFood) : []));

  const ordered = Arr.flatMap(s.orders, (o) =>
    o.stage === "ordered" && (neededBy === undefined || o.eta <= neededBy)
      ? Arr.filter(o.items, isFood)
      : [],
  );

  const allOrders = pending("ordered");

  const cart = Arr.flatMap(s.orders, (o) =>
    o.stage === "cart" && (neededBy === undefined || o.eta <= neededBy)
      ? Arr.filter(o.items, isFood)
      : [],
  );

  return Arr.filterMap(combine(items), (item) => {
    const qty = item.qty - sum(stock, item);
    const incoming = sum(ordered, item);
    const inCart = sum(cart, item);

    return qty > 0
      ? Result.succeed({
          ...item,
          qty,
          incoming,
          later: sum(allOrders, item) - incoming,
          cart: inCart,
          buy: Math.max(0, qty - incoming - inCart),
        })
      : Result.failVoid;
  });
};

export const remaining = (dish: K.Dish) => 100 - Arr.reduce(dish.logs, 0, (n, x) => n + x.percent);

export const zero = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

export const add = (a: K.Macros, b: K.Macros) => ({
  kcal: a.kcal + b.kcal,
  protein: a.protein + b.protein,
  carbs: a.carbs + b.carbs,
  fat: a.fat + b.fat,
});

const scale = (m: K.Nutrition, f: number) => ({
  source: m.source,
  kcal: m.kcal * f,
  protein: m.protein * f,
  carbs: m.carbs * f,
  fat: m.fat * f,
});

const round = (n: number) => Math.round((n + Number.EPSILON * n) * 100) / 100;

export const rounded = (m: K.Macros) => ({
  kcal: round(m.kcal),
  protein: round(m.protein),
  carbs: round(m.carbs),
  fat: round(m.fat),
});

const difference = (target: K.Macros, spent: K.Macros) =>
  rounded({
    kcal: target.kcal - spent.kcal,
    protein: target.protein - spent.protein,
    carbs: target.carbs - spent.carbs,
    fat: target.fat - spent.fat,
  });

const activePlan = (
  s: K.State,
  day: string,
  totals: K.Macros,
  complete: boolean,
): Pick<typeof K.Daily.Type, "plan"> => {
  const change = Arr.filter(s.targets ?? [], (t) => t.effectiveFrom <= day).sort((a, b) =>
    Str.localeCompare(b.effectiveFrom, a.effectiveFrom),
  )[0];

  if (change?.target == null) return {};

  const { effectiveFrom, target } = change;

  const plan = { effectiveFrom, target };

  return complete ? { plan: { ...plan, remaining: difference(target, totals) } } : { plan };
};

export const daily = (s: K.State, day: string) => {
  const entries = Arr.flatMap(s.meals, (d) =>
    Arr.filterMap(d.logs, (l) => {
      if (l.day !== day || l.by !== "me" || l.percent === 0) return Result.failVoid;
      const base = { ...l, dish: d.id, title: d.title };

      const row =
        d.missingLabels === undefined ? base : { ...base, missingLabels: d.missingLabels };

      if (d.nutrition === undefined) return Result.succeed(row);

      return Result.succeed({ ...row, nutrition: scale(d.nutrition, l.percent / 100) });
    }),
  );

  const result: (typeof K.Daily.Type)["entries"] = entries;

  const totals = rounded(Arr.reduce(result, zero, (total, e) => add(total, e.nutrition ?? zero)));

  const unmeasured = Arr.filterMap(result, (e) =>
    e.nutrition !== undefined && e.missingLabels === undefined
      ? Result.failVoid
      : Result.succeed(e.id),
  );

  return {
    day,
    totals,
    unmeasured,
    ...activePlan(s, day, totals, unmeasured.length === 0),
    entries: Arr.map(result, (e) =>
      e.nutrition === undefined
        ? e
        : { ...e, nutrition: { ...e.nutrition, ...rounded(e.nutrition) } },
    ),
  };
};

const byExpiry = (a: K.Lot, b: K.Lot) =>
  Str.localeCompare(a.expires ?? "z", b.expires ?? "z") ||
  Str.localeCompare(a.received, b.received);

export const allocate = (s: K.State, day: string, items: ReadonlyArray<K.Quantity>) => {
  const ordered = available(s, day).sort(byExpiry);

  return Arr.flatMap(combine(items), (item) => {
    const matching = Arr.filter(ordered, (x) => same(x, item));

    return Arr.filterMap(matching, (l, i) => {
      const qty = Math.min(l.qty, item.qty - sum(Arr.take(matching, i), item));

      return qty > 0 ? Result.succeed({ ...l, qty }) : Result.failVoid;
    });
  });
};

type Ingredient = K.Quantity & { readonly nutrition?: K.Nutrition };

export const foodTable = (s: K.State): ReadonlyArray<K.Reference> => {
  const saved = s.foods ?? [];

  return [
    ...Arr.map(saved, (f): K.Reference => ({
      food: f.food,
      matchedAs: f.matchedAs,
      nutrition: f.per100g,
      unit: "g",
    })),
    ...Arr.filter(references, (r) => r.unit !== "g" || !Arr.some(saved, (f) => f.food === r.food)),
  ];
};

const referenceFor = (item: K.Quantity, table: ReadonlyArray<K.Reference>) =>
  Option.getOrUndefined(Arr.findFirst(table, (r) => same(item, r)));

const forQuantity = (item: K.Quantity, basis: K.Nutrition) =>
  scale(basis, item.qty / (item.unit === "pc" ? 1 : 100));

const contribution = (item: Ingredient, table: ReadonlyArray<K.Reference>) => {
  const ref = referenceFor(item, table);
  const basis = item.nutrition ?? ref?.nutrition;

  if (basis === undefined) return { reference: false, ...item };

  const nutrients = forQuantity(item, basis);

  return { ...item, reference: item.nutrition === undefined, nutrition: nutrients };
};

export const breakdown = (item: K.Quantity, table: ReadonlyArray<K.Reference>) => {
  const ref = referenceFor(item, table);

  if (ref === undefined) return item;

  const nutrition = forQuantity(item, ref.nutrition);

  return { ...ref, ...item, nutrition: { ...nutrition, ...rounded(nutrition) } };
};

export const nutritionOf = (
  items: ReadonlyArray<Ingredient>,
  table: ReadonlyArray<K.Reference> = references,
) => {
  const parts = Arr.map(items, (item) => contribution(item, table));

  const missingLabels = Arr.dedupe(
    Arr.filterMap(parts, (l) =>
      l.nutrition === undefined ? Result.succeed(l.food) : Result.failVoid,
    ),
  );

  const known = Arr.filterMap(parts, (l) =>
    l.nutrition === undefined ? Result.failVoid : Result.succeed(l.nutrition),
  );

  if (known.length === 0) return { missingLabels };

  const source = Arr.some(parts, (l) => l.reference)
    ? Arr.some(items, (item) => item.nutrition !== undefined)
      ? "estimate using lot data and food references"
      : "estimate using food references"
    : "lot data";

  const totals = rounded(Arr.reduce(known, zero, add));

  if (missingLabels.length > 0)
    return { missingLabels, nutrition: { ...totals, source: "partial " + source } };

  return { nutrition: { ...totals, source } };
};

export const subtract = (s: K.State, used: ReadonlyArray<K.Lot>) =>
  Arr.filterMap(s.lots, (l) => {
    const taken = Option.getOrUndefined(Arr.findFirst(used, (x) => x.id === l.id))?.qty ?? 0;

    return taken < l.qty ? Result.succeed({ ...l, qty: l.qty - taken }) : Result.failVoid;
  });

// A ranking point trades off 20 kcal of excess or macro gap against taste and expiry.
const nutritionPenalty = (after: K.Macros) =>
  (Math.max(0, -after.kcal) +
    4 * Math.max(0, after.protein) +
    4 * Math.max(0, -after.carbs) +
    9 * Math.max(0, -after.fat)) /
  20;

const budgetOrder = (after?: K.Macros) => (after === undefined ? 2 : Number(after.kcal < 0));

export const options = (
  s: K.State,
  q: {
    readonly day: string;
    readonly minutes: number;
    readonly avoid?: ReadonlyArray<string>;
    readonly equipment?: ReadonlyArray<string>;
    readonly target?: typeof K.Target.Type;
    readonly limit?: number;
  },
) => {
  const today = DateTime.makeUnsafe(q.day);
  const soon = DateTime.formatIsoDateUtc(DateTime.add(today, { days: 2 }));
  const week = DateTime.formatIsoDateUtc(DateTime.subtract(today, { days: 7 }));
  const table = foodTable(s);
  const { totals, unmeasured, plan } = daily(s, q.day);

  const recipes = Arr.filter(
    s.recipes,
    (r) =>
      r.minutes <= q.minutes &&
      !Arr.some(r.ingredients, (x) => (q.avoid ?? []).includes(x.food)) &&
      Arr.every(r.equipment ?? [], (x) => (q.equipment ?? ["pan", "oven"]).includes(x)),
  );

  const ranked = Arr.map(recipes, (r): typeof K.Choice.Type & { readonly score: number } => {
    const missing = shortages(s, q.day, r.ingredients);
    const used = allocate(s, q.day, r.ingredients);

    const urgent = Arr.dedupe(
      Arr.filterMap(used, (x) =>
        x.expires !== undefined && x.expires <= soon ? Result.succeed(x.food) : Result.failVoid,
      ),
    );

    const check = Arr.filterMap(used, (x) =>
      x.estimated === true ? Result.succeed(x.id) : Result.failVoid,
    );

    const recent = Arr.some(s.meals, (m) => m.recipe === r.id && m.day >= week && m.day <= q.day);

    const estimate: Pick<K.Dish, "nutrition" | "missingLabels"> = nutritionOf(
      [...used, ...missing],
      table,
    );

    const known =
      estimate.missingLabels === undefined && unmeasured.length === 0
        ? estimate.nutrition
        : undefined;

    const after =
      plan?.remaining !== undefined && known !== undefined
        ? difference(plan.remaining, known)
        : undefined;

    const fit =
      after !== undefined
        ? -nutritionPenalty(after)
        : plan === undefined && q.target !== undefined && known !== undefined
          ? Number(known.kcal + totals.kcal <= q.target.kcal) +
            Number(known.protein + totals.protein >= q.target.protein)
          : 0;

    const choice = {
      id: r.id,
      title: r.title,
      minutes: r.minutes,
      rating: r.rating,
      missing,
      urgent,
      check,
      recent,
      ...estimate,
      score: r.rating + 3 * urgent.length - 2 * Number(recent) + fit,
    };

    return after === undefined ? choice : { ...choice, remainingAfter: after };
  });

  const choices = Arr.take(
    ranked.sort(
      (a, b) =>
        Number(a.missing.length > 0) - Number(b.missing.length > 0) ||
        budgetOrder(a.remainingAfter) - budgetOrder(b.remainingAfter) ||
        a.missing.length - b.missing.length ||
        a.check.length - b.check.length ||
        b.score - a.score ||
        a.minutes - b.minutes,
    ),
    q.limit ?? 3,
  );

  return plan === undefined ? { choices, unmeasured } : { choices, unmeasured, plan };
};

// ShoppingList proposes the three highest-rated recipes when neither recipes nor needs are given.
export const defaultRecipes = (s: K.State) =>
  Arr.take(
    [...s.recipes].sort((a, b) => b.rating - a.rating),
    3,
  );

export const leftovers = (s: K.State, day: string, food?: string) =>
  Arr.map(
    Arr.filter(
      s.meals,
      (m) =>
        !m.external &&
        m.day <= day &&
        remaining(m) > 0 &&
        (food === undefined || Arr.some(m.ingredients, (i) => i.food === food)),
    ),
    (m): typeof K.Balance.Type => {
      const row = {
        dish: m.id,
        prepared: m.day,
        expiryUnknown: m.expires === undefined,
        title: m.title,
        remaining: remaining(m),
        expired: expired(m, day),
      };

      return m.expires !== undefined ? { ...row, expires: m.expires } : row;
    },
  );
