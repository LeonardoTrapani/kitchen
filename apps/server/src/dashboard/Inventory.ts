import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Str from "effect/String";
import { amount, dayAndMonth, label } from "./format.ts";
import { Card, Empty, More, Pill, type H, type Snapshot } from "./parts.ts";

type Stock = Snapshot["inventory"];

type Lot = Stock["lots"][number];

type Low = Stock["low"][number];

type Leftover = Stock["leftovers"][number];

interface Row {
  readonly food: string;
  readonly unit: Lot["unit"];
  readonly lots: ReadonlyArray<Lot>;
  readonly usable: number;
  readonly expired: number;
  readonly expires: Option.Option<string>;
  readonly expiring: boolean;
  readonly low: Option.Option<Low>;
}

const places = [
  ["fridge", "Fridge"],
  ["pantry", "Pantry"],
  ["freezer", "Freezer"],
] as const;

const shown = 7;

const total = (lots: ReadonlyArray<Lot>) => Arr.reduce(lots, 0, (n, l) => n + l.qty);

const rowsOf = (lots: ReadonlyArray<Lot>, low: ReadonlyArray<Low>): ReadonlyArray<Row> => {
  const groups = Arr.groupBy(lots, (l) => l.food + " " + l.unit);

  return Arr.map(Record.values(groups), (group) => {
    const [first] = group;
    const usable = Arr.filter(group, (l) => !l.expired);
    const dates = Arr.flatMap(usable, (l) => (l.expires === undefined ? [] : [l.expires]));

    return {
      food: first.food,
      unit: first.unit,
      lots: usable,
      usable: total(usable),
      expired: total(Arr.filter(group, (l) => l.expired)),
      expires: Arr.head(Arr.sort(dates, Str.Order)),
      expiring: Arr.some(usable, (l) => l.expiring),
      low:
        usable.length === 0
          ? Option.none<Low>()
          : Arr.findFirst(low, (x) => x.food === first.food && x.unit === first.unit),
    };
  });
};

const urgency = (r: Row) => {
  if (r.expired > 0) return 0;

  if (r.expiring) return 1;

  if (Option.isSome(r.low)) return 2;

  return Arr.some(r.lots, (l) => l.opened !== undefined) ? 3 : 4;
};

const sorted = (rows: ReadonlyArray<Row>) =>
  [...rows].sort(
    (a, b) => urgency(a) - urgency(b) || Str.localeCompare(label(a.food), label(b.food)),
  );

const Item = (h: H, r: Row) => {
  const estimated = Arr.some(r.lots, (l) => l.estimated === true);
  const opened = Arr.some(r.lots, (l) => l.opened !== undefined);

  return h.li.children(
    h.div.class("item-main").children(
      h.span.class("item-title").attr("title", r.food).children(label(r.food)),
      opened || r.lots.length > 1
        ? h.span.class("item-meta").children(
            Arr.join(
              Arr.filter(
                [opened ? "Opened" : "", r.lots.length > 1 ? r.lots.length + " packages" : ""],
                (x) => x !== "",
              ),
              " · ",
            ),
          )
        : null,
    ),
    h.div.class("item-end").children(
      h.span.class("qty").children((estimated ? "~" : "") + amount(r.usable, r.unit)),
      r.expired > 0 || r.expiring || Option.isSome(r.low)
        ? h.div.class("chips").children(
            r.expired > 0 ? Pill(h, "Expired " + amount(r.expired, r.unit), "alert") : null,
            r.expiring
              ? Option.match(r.expires, {
                  onNone: () => null,
                  onSome: (expires) => Pill(h, "Exp " + dayAndMonth(expires), "amber"),
                })
              : null,
            Option.isSome(r.low) ? Pill(h, "Low", "outline") : null,
          )
        : null,
    ),
  );
};

const Place = (h: H, name: string, rows: ReadonlyArray<Row>) => {
  const ordered = sorted(rows);
  const rest = Arr.drop(ordered, shown);

  return h.div
    .class("group")
    .children(
      h.div.class("group-head").children(h.h3(name), Pill(h, String(rows.length))),
      rows.length === 0
        ? Empty(h, "No items in " + name + ".")
        : h.ul.class("list").children(Arr.map(Arr.take(ordered, shown), (r) => Item(h, r))),
      rest.length === 0
        ? null
        : More(
            h,
            "Show " + rest.length + " more in " + name,
            h.ul.class("list").children(Arr.map(rest, (r) => Item(h, r))),
          ),
    );
};

const Attention = (h: H, stock: Stock) => {
  const expired = Arr.filter(stock.lots, (l) => l.expired);
  const expiring = Arr.filter(stock.lots, (l) => l.expiring);

  if (expired.length + expiring.length + stock.low.length === 0) return null;

  return h.div
    .class("attention")
    .attr("role", "group")
    .attr("aria-label", "Needs attention")
    .children(
      h.strong("Needs attention"),
      Arr.map(expired, (l) =>
        Pill(h, "Expired · " + label(l.food) + " " + amount(l.qty, l.unit), "alert"),
      ),
      Arr.map(expiring, (l) =>
        Pill(
          h,
          "Exp " +
            dayAndMonth(l.expires ?? "") +
            " · " +
            label(l.food) +
            " " +
            amount(l.qty, l.unit),
          "amber",
        ),
      ),
      Arr.map(stock.low, (x) =>
        Pill(
          h,
          "Low · " +
            label(x.food) +
            " " +
            amount(x.qty, x.unit) +
            " of " +
            amount(x.serving, x.unit),
          "outline",
        ),
      ),
    );
};

const leftoverText = (l: Leftover) => {
  if (l.expired) return l.title + " · " + l.remaining + "% · expired";

  return (
    l.title +
    " · " +
    l.remaining +
    "% · " +
    (l.expires === undefined ? "expiry unknown" : "exp " + dayAndMonth(l.expires))
  );
};

const Leftovers = (h: H, leftovers: ReadonlyArray<Leftover>) =>
  leftovers.length === 0
    ? null
    : h.div.class("leftovers").children(
        h.strong("Leftovers"),
        Arr.map(leftovers, (l) => Pill(h, leftoverText(l), l.expired ? "alert" : undefined)),
      );

export const Inventory = (h: H, stock: Stock) => {
  const foods = Arr.dedupe(Arr.map(stock.lots, (l) => l.food)).length;

  const card = Card(h, "inventory", "Inventory", [
    Pill(h, foods + " foods · " + stock.lots.length + " lots"),
    h.p.class("sub").children("Low means usable stock below one serving of a saved recipe."),
  ]);

  return card.children(
    Attention(h, stock),
    Leftovers(h, stock.leftovers),
    stock.lots.length === 0 ? Empty(h, "No stock recorded yet.") : null,
    h.div.class("places").children(
      Arr.map(places, ([place, name]) =>
        Place(
          h,
          name,
          rowsOf(
            Arr.filter(stock.lots, (l) => l.place === place),
            stock.low,
          ),
        ),
      ),
    ),
  );
};
