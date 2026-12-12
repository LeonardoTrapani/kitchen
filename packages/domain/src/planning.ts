import * as Str from "effect/String";
import * as Option from "effect/Option";
import * as K from "@kitchen/contracts";
import * as Arr from "effect/Array";
import * as Result from "effect/Result";
import * as DateTime from "effect/DateTime";

const same = (a: K.Quantity, b: K.Quantity) => a.food === b.food && a.unit === b.unit;

const sum = (rows: ReadonlyArray<K.Quantity>, item: K.Quantity) =>
  Arr.reduce(rows, 0, (n, x) => (same(x, item) ? n + x.qty : n));

export const expired = (lot: { readonly expires?: string }, day: string) =>
  lot.expires !== undefined && lot.expires < day;

const combine = (items: ReadonlyArray<K.Quantity>) =>
  Arr.map(Arr.dedupeWith(items, same), (x) => ({ food: x.food, unit: x.unit, qty: sum(items, x) }));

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
    Arr.flatMap(s.orders, (o) => (o.stage === stage ? o.items : []));

  const ordered = Arr.flatMap(s.orders, (o) =>
    o.stage === "ordered" && (neededBy === undefined || o.eta <= neededBy) ? o.items : [],
  );

  const allOrders = pending("ordered");

  const cart = Arr.flatMap(s.orders, (o) =>
    o.stage === "cart" && (neededBy === undefined || o.eta <= neededBy) ? o.items : [],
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

const zero = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

const add = (a: K.Macros, b: K.Macros) => ({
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

const rounded = (m: K.Macros) => ({
  kcal: round(m.kcal),
  protein: round(m.protein),
  carbs: round(m.carbs),
  fat: round(m.fat),
});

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

  return {
    day,
    entries: Arr.map(result, (e) =>
      e.nutrition === undefined
        ? e
        : { ...e, nutrition: { ...e.nutrition, ...rounded(e.nutrition) } },
    ),
    totals: rounded(Arr.reduce(result, zero, (total, e) => add(total, e.nutrition ?? zero))),
    unmeasured: Arr.filterMap(result, (e) =>
      e.nutrition !== undefined && e.missingLabels === undefined
        ? Result.failVoid
        : Result.succeed(e.id),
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

export const nutritionOf = (used: ReadonlyArray<K.Lot>) => {
  const parts = Arr.filterMap(used, (l) =>
    l.nutrition !== undefined
      ? Result.succeed(scale(l.nutrition, l.qty / (l.unit === "pc" ? 1 : 100)))
      : Result.failVoid,
  );

  const missingLabels = Arr.dedupe(
    Arr.filterMap(used, (l) =>
      l.nutrition === undefined ? Result.succeed(l.food) : Result.failVoid,
    ),
  );

  if (parts.length === 0) return { missingLabels };
  const known = rounded(Arr.reduce(parts, zero, add));

  if (missingLabels.length > 0)
    return { missingLabels, nutrition: { ...known, source: "partial lot data" } };

  return { nutrition: { ...known, source: "lot data" } };
};

export const subtract = (s: K.State, used: ReadonlyArray<K.Lot>) =>
  Arr.filterMap(s.lots, (l) => {
    const taken = Option.getOrUndefined(Arr.findFirst(used, (x) => x.id === l.id))?.qty ?? 0;

    return taken < l.qty ? Result.succeed({ ...l, qty: l.qty - taken }) : Result.failVoid;
  });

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
  const { totals, unmeasured } = daily(s, q.day);

  const recipes = Arr.filter(
    s.recipes,
    (r) =>
      r.minutes <= q.minutes &&
      !Arr.some(r.ingredients, (x) => (q.avoid ?? []).includes(x.food)) &&
      Arr.every(r.equipment ?? [], (x) => (q.equipment ?? ["pan", "oven"]).includes(x)),
  );

  const ranked = Arr.map(recipes, (r) => {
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

    const estimate: Pick<K.Dish, "nutrition" | "missingLabels"> =
      missing.length > 0 ? {} : nutritionOf(used);

    const fit =
      q.target !== undefined &&
      unmeasured.length === 0 &&
      estimate.missingLabels === undefined &&
      estimate.nutrition !== undefined
        ? Number(estimate.nutrition.kcal + totals.kcal <= q.target.kcal) +
          Number(estimate.nutrition.protein + totals.protein >= q.target.protein)
        : 0;

    return {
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
  });

  return Arr.take(
    ranked.sort(
      (a, b) =>
        a.missing.length - b.missing.length ||
        a.check.length - b.check.length ||
        b.score - a.score ||
        a.minutes - b.minutes,
    ),
    q.limit ?? 3,
  );
};
