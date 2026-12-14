import * as S from "effect/Schema";
import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";

export const Id = S.String.check(S.isPattern(/^[a-z0-9][a-z0-9._-]{0,79}$/));

export const Day = S.String.check(
  S.isPattern(/^\d{4}-\d{2}-\d{2}$/),
  S.makeFilter(
    (day: string) =>
      Option.exists(DateTime.make(day), (dt) => DateTime.formatIsoDateUtc(dt) === day) ||
      "Expected a real calendar date",
  ),
);

const Range = (max: number) => S.isBetween({ minimum: 0, maximum: max });

export const Amount = S.Int.check(Range(10000000));

export const Positive = Amount.check(S.isGreaterThan(0));

export const Percent = S.Int.check(Range(100));

export const Text = S.NonEmptyString.check(S.isMaxLength(200));

const nutrient = S.Finite.check(S.isGreaterThanOrEqualTo(0));

export const Macros = S.Struct({
  kcal: nutrient,
  protein: nutrient,
  carbs: nutrient,
  fat: nutrient,
});

export type Macros = typeof Macros.Type;

export const Nutrition = S.Struct({ ...Macros.fields, source: Text });

export type Nutrition = typeof Nutrition.Type;

export const Quantity = S.Struct({
  food: Id,
  household: S.optionalKey(S.Never),
  unit: S.Literals(["g", "ml", "pc"]),
  qty: Positive,
});

export type Quantity = typeof Quantity.Type;

export const Lines = S.NonEmptyArray(Quantity).check(S.isMaxLength(80));

export const Household = S.Struct({
  household: Id,
  unit: S.Literal("pc"),
  qty: Positive,
  food: S.optionalKey(S.Never),
  nutrition: S.optionalKey(S.Never),
});

export type Household = typeof Household.Type;

export const ShoppingLine = S.Union([Quantity, Household]);

export type ShoppingLine = typeof ShoppingLine.Type;

export const ShoppingLines = S.NonEmptyArray(ShoppingLine).check(S.isMaxLength(80));

export const Place = S.Literals(["pantry", "fridge", "freezer"]);

export const Lot = S.Struct({
  ...Quantity.fields,
  id: Id,
  place: Place,
  received: Day,
  opened: S.optionalKey(Day),
  expires: S.optionalKey(Day),
  estimated: S.optionalKey(S.Boolean),
  nutrition: S.optionalKey(Nutrition),
});

export type Lot = typeof Lot.Type;

export const DeliveryItem = S.Union([
  Lot,
  S.Struct({
    ...Household.fields,
    id: S.optionalKey(S.Never),
    place: S.optionalKey(S.Never),
    received: S.optionalKey(S.Never),
    opened: S.optionalKey(S.Never),
    expires: S.optionalKey(S.Never),
    estimated: S.optionalKey(S.Never),
  }),
]);

export const Order = S.Struct({
  id: Id,
  eta: Day,
  items: ShoppingLines,
  stage: S.Literals(["cart", "ordered"]),
});

export type Order = typeof Order.Type;

export const Recipe = S.Struct({
  id: Id,
  title: Text,
  source: S.String.check(S.isPattern(/^https:\/\/(ricette|blog)\.giallozafferano\.it\/[^\s]+$/)),
  minutes: Positive,
  rating: S.Int.check(Range(10)),
  ingredients: Lines,
  equipment: Id.pipe(S.Array, S.optionalKey),
});

export type Recipe = typeof Recipe.Type;

export const Log = S.Struct({
  id: Id,
  day: Day,
  percent: Percent,
  by: S.Literals(["me", "others", "waste"]),
});

export type Log = typeof Log.Type;

export const Dish = S.Struct({
  id: Id,
  title: Text,
  day: Day,
  ingredients: S.Array(Quantity),
  nutrition: S.optionalKey(Nutrition),
  missingLabels: Id.pipe(S.Array, S.optionalKey),
  logs: S.Array(Log),
  expires: S.optionalKey(Day),
  recipe: S.optionalKey(Id),
  external: S.Boolean,
});

export type Dish = typeof Dish.Type;

const DailyTarget = S.Struct({
  kcal: Positive,
  protein: Positive,
  carbs: Amount,
  fat: Amount,
});

export const TargetChange = S.Struct({
  effectiveFrom: Day,
  target: S.NullOr(DailyTarget),
});

const BalanceMacros = S.Struct({
  kcal: S.Finite,
  protein: S.Finite,
  carbs: S.Finite,
  fat: S.Finite,
});

export const Plan = S.Struct({
  effectiveFrom: Day,
  target: DailyTarget,
  remaining: S.optionalKey(BalanceMacros),
});

export const Match = {
  matchedAs: S.optionalKey(Text),
  gramsPerPiece: S.optionalKey(Positive),
};

export const Reference = S.Struct({
  food: Id,
  unit: Quantity.fields.unit,
  nutrition: Nutrition,
  matchedAs: Text,
  gramsPerPiece: S.optionalKey(Positive),
});

export type Reference = typeof Reference.Type;

const label = Text.check(S.isPattern(/\S/));

const grams = S.Finite.check(Range(100));

export const Food = S.Struct({
  food: Id,
  matchedAs: label,
  per100g: S.Struct({
    kcal: S.Finite.check(Range(900)),
    protein: grams,
    carbs: grams,
    fat: grams,
    source: label,
  }),
});

export type Food = typeof Food.Type;

export const LeftoverExpiry = { dish: Id, expires: S.NullOr(Day) };

export const DeliveryLine = S.Struct({ ...Quantity.fields, id: Id });

export const ReceivedLine = S.Union([DeliveryLine, Household]);

export const ClosedOrder = S.Struct({
  order: Order,
  received: S.Array(ReceivedLine),
  revision: S.Int,
});

export const LotWaste = S.Struct({ ...DeliveryLine.fields, revision: S.Int });

export const State = S.Struct({
  lots: S.Array(Lot),
  orders: S.Array(Order),
  closed: S.Array(Id),
  history: ClosedOrder.pipe(S.Array, S.optionalKey),
  waste: LotWaste.pipe(S.Array, S.optionalKey),
  seenLots: S.Array(Id),
  recipes: S.Array(Recipe),
  meals: S.Array(Dish),
  foods: Food.pipe(S.Array, S.optionalKey),
  targets: TargetChange.pipe(S.Array, S.optionalKey),
  revision: S.Int,
});

export type State = typeof State.Type;

export const Shortage = S.Struct({
  ...Quantity.fields,
  qty: S.Int,
  incoming: S.Int,
  later: S.Int,
  cart: S.Int,
  buy: S.Int,
});

export const HouseholdPlan = S.Struct({
  ...Household.fields,
  qty: S.Int,
  incoming: S.Int,
  later: S.Int,
  cart: S.Int,
  laterCart: S.Int,
  buy: S.Int,
});

export const Target = S.Struct({ kcal: Positive, protein: Positive });

export const Choice = S.Struct({
  remainingAfter: S.optionalKey(BalanceMacros),
  id: Id,
  title: Text,
  minutes: Positive,
  rating: S.Finite,
  missing: S.Array(Shortage),
  urgent: S.Array(Id),
  recent: S.Boolean,
  check: S.Array(Id),
  missingLabels: Id.pipe(S.Array, S.optionalKey),
  nutrition: S.optionalKey(Nutrition),
});

export const Daily = S.Struct({
  plan: S.optionalKey(Plan),
  day: Day,
  totals: Macros,
  unmeasured: S.Array(Id),
  entries: S.Array(
    S.Struct({
      ...Log.fields,
      dish: Id,
      title: Text,
      missingLabels: Id.pipe(S.Array, S.optionalKey),
      nutrition: S.optionalKey(Nutrition),
    }),
  ),
});

export const Balance = S.Struct({
  dish: Id,
  title: Text,
  remaining: Percent,
  prepared: Day,
  expiryUnknown: S.Boolean,
  expires: S.optionalKey(Day),
  expired: S.Boolean,
});

export const Receipt = { revision: S.Int };

export const Change = { expectedRevision: S.optionalKey(S.Int.check(S.isGreaterThanOrEqualTo(0))) };

export const LotAdjustment = {
  id: Id,
  qty: Amount,
  reason: S.Literals(["count", "others", "waste", "move", "opened"]),
  place: S.optionalKey(Place),
  expires: S.optionalKey(Day),
  opened: S.optionalKey(Day),
  estimated: S.optionalKey(S.Boolean),
  nutrition: S.optionalKey(Nutrition),
};

export const MealReceipt = {
  missingLabels: Id.pipe(S.Array, S.optionalKey),
  ...Receipt,
  dish: Id,
  remaining: Percent,
  whole: S.optionalKey(Nutrition),
};

export const IntakeStatus = S.Literals(["upcoming", "none", "partial", "complete"]);

export const DayNutrition = S.Struct({
  day: Day,
  status: IntakeStatus,
  totals: Macros,
  target: S.optionalKey(DailyTarget),
});

export const StockLot = S.Struct({ ...Lot.fields, expired: S.Boolean, expiring: S.Boolean });

export const LowStock = S.Struct({
  ...Quantity.fields,
  serving: Positive,
  recipes: S.NonEmptyArray(Id),
});

export const Dashboard = S.Struct({
  day: Day,
  revision: S.Int,
  today: Daily,
  week: S.Struct({
    days: S.Array(DayNutrition),
    totals: Macros,
    target: S.optionalKey(Macros),
  }),
  cook: S.Struct({ ready: S.Array(Choice), nearMiss: S.Array(Choice) }),
  shopping: S.Struct({
    planned: S.Array(S.Struct({ id: Id, title: Text })),
    missing: S.Array(Shortage),
    household: S.Array(HouseholdPlan),
    orders: S.Array(Order),
  }),
  inventory: S.Struct({
    lots: S.Array(StockLot),
    low: S.Array(LowStock),
    leftovers: S.Array(Balance),
  }),
});

export type Dashboard = typeof Dashboard.Type;
