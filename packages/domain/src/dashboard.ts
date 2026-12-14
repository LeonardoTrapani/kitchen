import * as K from "@kitchen/contracts";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";
import { Kitchen } from "./Kitchen.ts";
import {
  add,
  daily,
  defaultRecipes,
  expired,
  householdPlan,
  leftovers,
  options,
  rounded,
  same,
  shortages,
  sum,
  zero,
} from "./planning.ts";

const shift = (day: string, days: number) =>
  DateTime.formatIsoDateUtc(DateTime.add(DateTime.makeUnsafe(day), { days }));

// Monday to Sunday of the calendar week containing day. Days are already Milan dates.
const weekOf = (day: string) => {
  const weekday = DateTime.getPartUtc(DateTime.makeUnsafe(day), "weekDay");
  const monday = shift(day, -((weekday + 6) % 7));

  return Arr.makeBy(7, (i) => shift(monday, i));
};

const status = (day: string, today: string, intake: typeof K.Daily.Type) => {
  if (day > today) return "upcoming" as const;

  if (intake.entries.length === 0) return "none" as const;

  return intake.unmeasured.length > 0 ? ("partial" as const) : ("complete" as const);
};

const week = (s: K.State, today: string) => {
  const days = Arr.map(weekOf(today), (day): typeof K.DayNutrition.Type => {
    const intake = daily(s, day);
    const row = { day, status: status(day, today, intake), totals: intake.totals };

    return intake.plan === undefined ? row : { ...row, target: intake.plan.target };
  });

  const elapsed = Arr.filter(days, (d) => d.day <= today);
  const totals = rounded(Arr.reduce(elapsed, zero, (n, d) => add(n, d.totals)));

  const targets = Arr.filterMap(elapsed, (d) =>
    d.target === undefined ? Result.failVoid : Result.succeed(d.target),
  );

  // A week total is comparable only when every elapsed day has its own target.
  if (targets.length === 0 || targets.length < elapsed.length) return { days, totals };

  return { days, totals, target: rounded(Arr.reduce(targets, zero, add)) };
};

/**
 * A food is low when its usable stock in one unit (unexpired lots already received, any place) is
 * above zero but below what one saved recipe needs for a single serving in that unit.
 */
const lowStock = (s: K.State, usable: ReadonlyArray<K.Lot>) =>
  Arr.filterMap(
    Arr.dedupeWith(
      Arr.flatMap(s.recipes, (r) => r.ingredients),
      same,
    ),
    (item): Result.Result<typeof K.LowStock.Type, void> => {
      const qty = sum(usable, item);
      const short = Arr.filter(s.recipes, (r) => sum(r.ingredients, item) > qty);
      const [first, ...rest] = Arr.map(short, (r) => r.id);

      if (qty === 0 || first === undefined) return Result.failVoid;

      const serving = Math.max(...Arr.map(short, (r) => sum(r.ingredients, item)));

      return Result.succeed({
        food: item.food,
        unit: item.unit,
        qty,
        serving,
        recipes: [first, ...rest],
      });
    },
  ).sort((a, b) => (a.food < b.food ? -1 : Number(a.food > b.food)));

const inventory = (s: K.State, day: string) => {
  const soon = shift(day, 2);

  const lots = Arr.map(
    Arr.filter(s.lots, (l) => l.received <= day),
    (l) => {
      const gone = expired(l, day);

      return {
        ...l,
        expired: gone,
        expiring: !gone && l.expires !== undefined && l.expires <= soon,
      };
    },
  );

  return {
    lots,
    low: lowStock(
      s,
      Arr.filter(lots, (l) => !l.expired),
    ),
    leftovers: leftovers(s, day),
  };
};

const shopping = (s: K.State, day: string) => {
  const planned = defaultRecipes(s);

  return {
    planned: Arr.map(planned, (r) => ({ id: r.id, title: r.title })),
    missing: shortages(
      s,
      day,
      Arr.flatMap(planned, (r) => r.ingredients),
    ),
    household: householdPlan(s, []),
    orders: s.orders,
  };
};

const cook = (s: K.State, day: string) => {
  const { choices } = options(s, {
    day,
    minutes: Number.POSITIVE_INFINITY,
    equipment: Arr.dedupe(Arr.flatMap(s.recipes, (r) => r.equipment ?? [])),
    limit: s.recipes.length,
  });

  return {
    ready: Arr.filter(choices, (c) => c.missing.length === 0),
    // Fewest missing ingredients first. The sort is stable, so ties keep Kitchen's ranking.
    nearMiss: Arr.filter(choices, (c) => c.missing.length > 0).sort(
      (a, b) => a.missing.length - b.missing.length,
    ),
  };
};

/** One read-only view of the whole kitchen on a Milan day, built from the same rules as the queries. */
export const dashboard = (s: K.State, day: string): K.Dashboard => ({
  day,
  revision: s.revision,
  today: daily(s, day),
  week: week(s, day),
  cook: cook(s, day),
  shopping: shopping(s, day),
  inventory: inventory(s, day),
});

export const readDashboard = Effect.fn("Dashboard")(function* (day: string) {
  const kitchen = yield* Kitchen;

  const s = yield* kitchen.get("home");

  return dashboard(s, day);
});
