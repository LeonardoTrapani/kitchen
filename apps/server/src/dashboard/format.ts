import type * as K from "@kitchen/contracts";
import * as DateTime from "effect/DateTime";
import { pipe } from "effect/Function";
import * as Str from "effect/String";

const whole = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });

const thousands = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 });

const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });

const short = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

const long = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const dayMonth = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

const date = (day: string) => DateTime.toDateUtc(DateTime.makeUnsafe(day));

export const number = (n: number) => whole.format(Math.round(n));

export const compact = (n: number) => (n >= 1000 ? thousands.format(n / 1000) + "k" : number(n));

export const weekdayOf = (day: string) => weekday.format(date(day));

export const shortDate = (day: string) => short.format(date(day));

export const longDate = (day: string) => long.format(date(day));

export const dayAndMonth = (day: string) => dayMonth.format(date(day));

/** Slugs read as words: `chicken-breast` becomes `Chicken breast`. */
export const label = (slug: string) =>
  pipe(slug, Str.replaceAll(/[-_.]+/g, " "), Str.trim, Str.capitalize);

export const amount = (qty: number, unit: K.Quantity["unit"]) => number(qty) + " " + unit;

export const signed = (n: number, unit: string) =>
  n >= 0 ? number(n) + " " + unit + " left" : "+" + number(-n) + " " + unit + " over";

export const macros = (m: K.Macros) =>
  number(m.kcal) +
  " kcal · " +
  number(m.protein) +
  " P · " +
  number(m.carbs) +
  " C · " +
  number(m.fat) +
  " F";
