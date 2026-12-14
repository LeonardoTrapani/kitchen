import * as Arr from "effect/Array";
import { compact, dayAndMonth, macros, number, shortDate, signed, weekdayOf } from "./format.ts";
import { Bar, Card, Empty, fillFor, More, Pill, share, type H, type Snapshot } from "./parts.ts";

type Daily = Snapshot["today"];

type Week = Snapshot["week"];

type Day = Week["days"][number];

type Macro = "protein" | "carbs" | "fat";

const macroNames = [
  ["protein", "Protein"],
  ["carbs", "Carbs"],
  ["fat", "Fat"],
] as const;

const Metric = (h: H, title: string, eaten: number, target?: number) => {
  const value = h.dd.children(number(eaten) + " ");

  if (target === undefined)
    return h.div.class("metric").children(h.dt(title), value.children(h.small("g")));

  return h.div
    .class("metric")
    .children(
      h.dt(title),
      value.children(h.small("/ " + number(target) + " g")),
      Bar(h, share(eaten, target), eaten > target ? "over" : "ok", "thin"),
    );
};

const TodayMacro = (h: H, today: Daily, [key, title]: readonly [Macro, string]) => {
  const target = today.plan?.target[key];
  const metric = Metric(h, title, today.totals[key], target);
  const left = today.plan?.remaining?.[key];

  return left === undefined
    ? metric
    : metric.children(
        h.span.class(left < 0 ? "note tone-amber" : "note").children(signed(left, "g")),
      );
};

const heroStatus = (h: H, today: Daily) => {
  // The head already says when no target is active.
  if (today.plan === undefined) return null;

  if (today.plan.remaining === undefined)
    return h.span.class("hero-status tone-amber").children("Balance paused");

  const left = today.plan.remaining.kcal;
  const tone = fillFor(today.totals.kcal, today.plan.target.kcal, true);

  return h.span
    .class(
      left >= 0
        ? "hero-status tone-herb"
        : tone === "far"
          ? "hero-status tone-alert"
          : "hero-status tone-amber",
    )
    .children(signed(left, "kcal"));
};

const Entries = (h: H, today: Daily) =>
  More(
    h,
    "Today's meals (" + today.entries.length + ")",
    h.ul
      .class("list")
      .children(
        Arr.map(today.entries, (e) =>
          h.li.children(
            h.div
              .class("item-main")
              .children(
                h.span.class("item-title").children(e.title),
                h.span
                  .class("item-meta")
                  .children(e.percent < 100 ? e.percent + "% of the dish" : "Whole dish"),
              ),
            e.nutrition === undefined || e.missingLabels !== undefined
              ? Pill(h, "Unmeasured", "amber")
              : h.span.class("item-meta num").children(macros(e.nutrition)),
          ),
        ),
      ),
  );

const TodayHead = (h: H, today: Daily) => [
  Pill(
    h,
    today.plan === undefined
      ? "No active target"
      : "Target " + number(today.plan.target.kcal) + " kcal",
    today.plan === undefined ? undefined : "herb",
  ),
  today.unmeasured.length > 0
    ? Pill(h, "Incomplete · " + today.unmeasured.length + " unmeasured", "amber")
    : null,
];

const Today = (h: H, today: Daily) => {
  const target = today.plan?.target;
  const complete = today.unmeasured.length === 0;

  const card = Card(h, "today", "Today", TodayHead(h, today)).children(
    h.div
      .class("hero")
      .children(
        h.p
          .class("hero-value")
          .children(
            number(today.totals.kcal),
            h.small(target === undefined ? "kcal eaten" : "/ " + number(target.kcal) + " kcal"),
          ),
        heroStatus(h, today),
      ),
  );

  const withBar =
    target === undefined
      ? card
      : card.children(
          Bar(
            h,
            share(today.totals.kcal, target.kcal),
            fillFor(today.totals.kcal, target.kcal, complete),
          ),
        );

  return withBar.children(
    h.dl.class("triad").children(Arr.map(macroNames, (m) => TodayMacro(h, today, m))),
    today.entries.length === 0 ? Empty(h, "Nothing logged yet today.") : Entries(h, today),
  );
};

const chartTop = (days: ReadonlyArray<Day>) => {
  const kcal = Math.max(1, ...Arr.map(days, (d) => d.totals.kcal));
  const target = Math.max(0, ...Arr.map(days, (d) => d.target?.kcal ?? 0));

  // With targets, bars stop at 130% of the highest one so one large day keeps the rest readable.
  return target === 0 ? kcal : target * 1.3;
};

const columnClass = (d: Day) => {
  if (d.status === "upcoming" || d.status === "none") return "col stub";

  if (d.status === "partial") return "col partial";

  const fill = d.target === undefined ? "ok" : fillFor(d.totals.kcal, d.target.kcal, true);

  return fill === "ok" ? "col" : "col " + fill;
};

const Column = (h: H, d: Day, today: string, top: number) => {
  const empty = d.status === "upcoming" || d.status === "none";
  const height = empty ? 2 : Math.max(2, (Math.min(d.totals.kcal, top) / top) * 120);

  const marks = [
    h.rect
      .class(columnClass(d))
      .attrs({ x: "4", y: String(130 - height), width: "12", height: String(height), rx: "2" }),
    h.line
      .class("base")
      .attrs({ x1: "0", x2: "20", y1: "130", y2: "130", "vector-effect": "non-scaling-stroke" }),
  ];

  const ticks =
    d.target === undefined
      ? []
      : [
          h.line.class("target").attrs({
            x1: "0",
            x2: "20",
            y1: String(130 - (Math.min(d.target.kcal, top) / top) * 120),
            y2: String(130 - (Math.min(d.target.kcal, top) / top) * 120),
            "vector-effect": "non-scaling-stroke",
          }),
        ];

  return h.div
    .class(d.day === today ? "chart-day today" : "chart-day")
    .children(
      h.span.class("value num").children(empty ? "" : compact(d.totals.kcal)),
      h.svg
        .attrs({ viewBox: "0 0 20 132", preserveAspectRatio: "none", "aria-hidden": "true" })
        .children([...marks, ...ticks]),
      h.span.class("label").children(weekdayOf(d.day)),
    );
};

const statusText = (d: Day) => {
  const text = {
    upcoming: "Upcoming",
    none: "Nothing logged",
    partial: "Partial",
    complete: "Complete",
  } as const;

  return d.target === undefined && d.status !== "upcoming"
    ? text[d.status] + " · no target"
    : text[d.status];
};

const Breakdown = (h: H, days: ReadonlyArray<Day>) =>
  More(
    h,
    "Daily breakdown (7 days)",
    h.div
      .class("table-wrap")
      .children(
        h.table.children(
          h.caption.class("sr").children("Daily intake against each day's target"),
          h.thead.children(
            h.tr.children(
              h.th("Day"),
              h.th("Kcal"),
              h.th("P"),
              h.th("C"),
              h.th("F"),
              h.th("Target"),
              h.th("Status"),
            ),
          ),
          h.tbody.children(
            Arr.map(days, (d) =>
              h.tr.children(
                h.td(shortDate(d.day)),
                h.td(d.status === "upcoming" ? "–" : number(d.totals.kcal)),
                h.td(d.status === "upcoming" ? "–" : number(d.totals.protein)),
                h.td(d.status === "upcoming" ? "–" : number(d.totals.carbs)),
                h.td(d.status === "upcoming" ? "–" : number(d.totals.fat)),
                h.td(d.target === undefined ? "None" : number(d.target.kcal)),
                h.td(statusText(d)),
              ),
            ),
          ),
        ),
      ),
  );

const WeekMetric = (h: H, title: string, unit: string, eaten: number, target?: number) => {
  const metric = h.div
    .class("metric")
    .children(
      h.dt(title),
      h.dd.children(
        number(eaten) + " ",
        h.small(target === undefined ? unit : "/ " + number(target) + " " + unit),
      ),
    );

  return target === undefined
    ? metric
    : metric.children(Bar(h, share(eaten, target), eaten > target ? "over" : "ok", "micro"));
};

const elapsedFlags = (h: H, days: ReadonlyArray<Day>) => {
  const elapsed = Arr.filter(days, (d) => d.status !== "upcoming");

  const list = (rows: ReadonlyArray<Day>) =>
    Arr.join(
      Arr.map(rows, (d) => weekdayOf(d.day)),
      ", ",
    );

  const untargeted = Arr.filter(elapsed, (d) => d.target === undefined);
  const partial = Arr.filter(elapsed, (d) => d.status === "partial");
  const none = Arr.filter(elapsed, (d) => d.status === "none");

  return [
    untargeted.length > 0 ? Pill(h, "No target: " + list(untargeted), "outline") : null,
    partial.length > 0 ? Pill(h, "Partial intake: " + list(partial), "amber") : null,
    none.length > 0 ? Pill(h, "Nothing logged: " + list(none)) : null,
  ];
};

// Totals are compared only when every day so far has a target; otherwise the flags name the gaps.
const WeekPill = (h: H, week: Week) => {
  if (week.target !== undefined) {
    const complete = !Arr.some(week.days, (d) => d.status === "partial");
    const fill = fillFor(week.totals.kcal, week.target.kcal, complete);
    const tones = { ok: "herb", far: "alert", over: "amber", partial: "amber" } as const;

    return Pill(
      h,
      number(week.totals.kcal) + " / " + number(week.target.kcal) + " kcal",
      tones[fill],
    );
  }

  return Arr.some(week.days, (d) => d.target !== undefined)
    ? Pill(h, "Targets missing on some days", "outline")
    : Pill(h, "No targets this week");
};

const ThisWeek = (h: H, week: Week, today: string) => {
  const first = week.days[0]?.day ?? today;
  const last = week.days[week.days.length - 1]?.day ?? today;
  const top = chartTop(week.days);
  const target = week.target;

  const head = Card(h, "week", "This week", [
    WeekPill(h, week),
    h.p
      .class("sub")
      .children(
        weekdayOf(first) +
          " " +
          dayAndMonth(first) +
          " – " +
          weekdayOf(last) +
          " " +
          dayAndMonth(last) +
          " · totals through today against each day's target",
      ),
  ]);

  const flags = elapsedFlags(h, week.days);

  return head.children(
    Arr.some(flags, (f) => f !== null) ? h.div.class("flags").children(flags) : null,
    h.figure.class("chart").children(Arr.map(week.days, (d) => Column(h, d, today, top))),
    h.dl
      .class("ledger")
      .children(
        WeekMetric(h, "Kcal", "kcal", week.totals.kcal, target?.kcal),
        ...Arr.map(macroNames, ([key, title]) =>
          WeekMetric(h, title, "g", week.totals[key], target?.[key]),
        ),
      ),
    Breakdown(h, week.days),
  );
};

export const Nutrition = (h: H, snapshot: Snapshot) => {
  const today = Today(h, snapshot.today);

  return h.div
    .class("band nutrition")
    .attrs({ id: "nutrition" })
    .children(today, ThisWeek(h, snapshot.week, snapshot.day));
};
