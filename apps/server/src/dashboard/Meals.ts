import * as Arr from "effect/Array";
import { amount, dayAndMonth, label, macros, number, signed } from "./format.ts";
import { Card, Empty, More, Pill, type H, type Snapshot } from "./parts.ts";

type Choice = Snapshot["cook"]["ready"][number];

type Shortage = Choice["missing"][number];

type Order = Snapshot["shopping"]["orders"][number];

const readyShown = 5;

const nearShown = 3;

const buyShown = 10;

const covered = (s: Shortage) =>
  Arr.filter(
    [
      s.cart > 0 ? amount(s.cart, s.unit) + " in cart" : "",
      s.incoming > 0 ? amount(s.incoming, s.unit) + " incoming" : "",
      s.later > 0 ? amount(s.later, s.unit) + " arriving later" : "",
    ],
    (x) => x !== "",
  );

const Fit = (h: H, c: Choice) => {
  if (c.nutrition === undefined || c.missingLabels !== undefined)
    return Pill(h, "Nutrition incomplete", "amber");

  const after = c.remainingAfter;

  if (after === undefined) return null;

  return after.kcal >= 0
    ? Pill(h, "Fits today · " + signed(after.kcal, "kcal"), "herb")
    : Pill(h, signed(after.kcal, "kcal") + " today", "amber");
};

const recipeRow = (h: H, foods: ReadonlyMap<string, string>) => (c: Choice) =>
  h.li.children(
    h.div.class("item-main").children(
      h.span.class("item-title").children(c.title),
      h.span.class("item-meta num").children(number(c.minutes) + " min · ★ " + c.rating + "/10"),
      h.div.class("chips").children(
        Arr.map(c.urgent, (food) => Pill(h, "Uses soon: " + label(food), "amber")),
        Arr.map(Arr.dedupe(Arr.map(c.check, (lot) => foods.get(lot) ?? lot)), (food) =>
          Pill(h, "Check quantity · " + label(food)),
        ),
        c.recent ? Pill(h, "Cooked in the last 7 days") : null,
        Arr.map(c.missing, (s) =>
          Pill(
            h,
            "Missing " +
              amount(s.qty, s.unit) +
              " " +
              label(s.food) +
              Arr.join(
                Arr.map(covered(s), (x) => " · " + x),
                "",
              ),
            s.buy > 0 ? "outline" : "herb",
          ),
        ),
      ),
    ),
    h.div
      .class("item-end")
      .children(
        c.nutrition === undefined
          ? null
          : h.span.class("item-meta num").children(macros(c.nutrition)),
        Fit(h, c),
      ),
  );

const Ready = (h: H, ready: ReadonlyArray<Choice>, render: ReturnType<typeof recipeRow>) => {
  if (ready.length === 0) return Empty(h, "Nothing is fully cookable from current stock.");

  const rest = Arr.drop(ready, readyShown);

  return h.div.children(
    h.ul.class("list").children(Arr.map(Arr.take(ready, readyShown), render)),
    rest.length === 0
      ? null
      : More(
          h,
          "Show " + rest.length + " more ready",
          h.ul.class("list").children(Arr.map(rest, render)),
        ),
  );
};

const NearMiss = (h: H, near: ReadonlyArray<Choice>, render: ReturnType<typeof recipeRow>) => {
  if (near.length === 0) return null;

  const rest = Arr.drop(near, nearShown);

  return h.div
    .class("inset")
    .children(
      h.h3("Almost ready"),
      h.ul.class("list").children(Arr.map(Arr.take(near, nearShown), render)),
      rest.length === 0
        ? null
        : More(
            h,
            "All other recipes (" + rest.length + " more)",
            h.ul.class("list").children(Arr.map(rest, render)),
          ),
    );
};

const CookNow = (h: H, snapshot: Snapshot) => {
  const cook = snapshot.cook;
  const foods = new Map(Arr.map(snapshot.inventory.lots, (lot) => [lot.id, lot.food] as const));
  const render = recipeRow(h, foods);

  const head = [
    Pill(h, cook.ready.length + " ready", cook.ready.length > 0 ? "herb" : undefined),
    Pill(h, cook.nearMiss.length + " missing something"),
  ];

  const card = Card(h, "cook-now", "Cook now", head);

  if (cook.ready.length === 0 && cook.nearMiss.length === 0)
    return card.children(Empty(h, "No recipes saved yet."));

  return card.children(Ready(h, cook.ready, render), NearMiss(h, cook.nearMiss, render));
};

const BuyRow = (h: H, s: Shortage) => {
  const note = covered(s);

  return h.li.children(
    h.div
      .class("buy")
      .children(
        h.span.class("marker").attr("aria-hidden", "true"),
        h.div
          .class("item-main")
          .children(
            h.span.class("item-title").attr("title", s.food).children(label(s.food)),
            note.length === 0
              ? null
              : h.span.class("item-meta").children("Also " + Arr.join(note, ", ")),
          ),
      ),
    h.span.class("qty").children(amount(s.buy, s.unit)),
  );
};

const CoveredRow = (h: H, s: Shortage) =>
  h.li.children(
    h.span
      .class("item-title")
      .attr("title", s.food)
      .children(label(s.food) + " " + amount(s.qty, s.unit)),
    h.span.class("item-meta").children(Arr.join(covered(s), ", ")),
  );

const OrderRow = (h: H, o: Order) =>
  h.li.children(
    h.div.class("item-main").children(
      h.span.class("item-title").children(o.stage === "ordered" ? "Ordered" : "Cart"),
      h.span.class("item-meta").children(
        Arr.join(
          Arr.map(o.items, (i) =>
            i.food === undefined
              ? amount(i.qty, i.unit) + " " + label(i.household)
              : amount(i.qty, i.unit) + " " + label(i.food),
          ),
          " · ",
        ),
      ),
    ),
    Pill(h, "ETA " + dayAndMonth(o.eta), o.stage === "ordered" ? "herb" : undefined),
  );

const Orders = (h: H, shopping: Snapshot["shopping"], open: boolean) => {
  const summary = "Cart & incoming orders (" + shopping.orders.length + ")";

  if (shopping.orders.length === 0) return Empty(h, "No open carts or orders.");

  const list = h.ul.class("list").children(Arr.map(shopping.orders, (o) => OrderRow(h, o)));

  return open ? More(h, summary, list).attr("open", "") : More(h, summary, list);
};

const Shopping = (h: H, shopping: Snapshot["shopping"]) => {
  const buy = Arr.filter(shopping.missing, (s) => s.buy > 0);
  const coveredLines = Arr.filter(shopping.missing, (s) => s.buy === 0);
  const incoming = Arr.filter(shopping.orders, (o) => o.stage === "ordered").length;

  const household = Arr.filter(
    shopping.household,
    (x) => x.cart + x.incoming + x.later + x.laterCart > 0,
  );

  const head = [
    Pill(h, buy.length + " to buy", buy.length > 0 ? "amber" : "herb"),
    incoming > 0 ? Pill(h, incoming + " incoming", "herb") : null,
    h.p.class("sub").children(
      shopping.planned.length === 0
        ? "No recipes to plan from."
        : "For the top-rated recipes: " +
            Arr.join(
              Arr.map(shopping.planned, (r) => r.title),
              ", ",
            ) +
            ". Carts and orders already count.",
    ),
  ];

  const rest = Arr.drop(buy, buyShown);

  return Card(h, "shopping", "Shopping list", head).children(
    buy.length === 0
      ? Empty(h, "Nothing to buy. Stock and open orders cover the planned recipes.", true)
      : h.ul.class("list").children(Arr.map(Arr.take(buy, buyShown), (s) => BuyRow(h, s))),
    rest.length === 0
      ? null
      : More(
          h,
          "Show " + rest.length + " more to buy",
          h.ul.class("list").children(Arr.map(rest, (s) => BuyRow(h, s))),
        ),
    coveredLines.length === 0
      ? null
      : More(
          h,
          "Covered by carts and orders (" + coveredLines.length + ")",
          h.ul.class("list").children(Arr.map(coveredLines, (s) => CoveredRow(h, s))),
        ),
    household.length === 0
      ? null
      : More(
          h,
          "Household items on order (" + household.length + ")",
          h.ul
            .class("list")
            .children(
              Arr.map(household, (x) =>
                h.li.children(
                  h.span.class("item-title").children(label(x.household)),
                  h.span
                    .class("qty")
                    .children(
                      number(x.cart + x.laterCart) +
                        " in cart · " +
                        number(x.incoming + x.later) +
                        " ordered",
                    ),
                ),
              ),
            ),
        ),
    Orders(h, shopping, buy.length === 0),
  );
};

export const Meals = (h: H, snapshot: Snapshot) =>
  h.div.class("band action").children(CookNow(h, snapshot), Shopping(h, snapshot.shopping));
