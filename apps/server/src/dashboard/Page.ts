import { Html } from "@effect/ui/html";
import * as K from "@kitchen/contracts";
import * as Arr from "effect/Array";
import * as S from "effect/Schema";
import { longDate } from "./format.ts";
import { Inventory } from "./Inventory.ts";
import { Meals } from "./Meals.ts";
import { Nutrition } from "./Nutrition.ts";
import { Pill, type H, type Snapshot } from "./parts.ts";

const sections = [
  ["#nutrition", "Nutrition"],
  ["#cook-now", "Cook now"],
  ["#shopping", "Shopping"],
  ["#inventory", "Inventory"],
] as const;

const Masthead = (h: H, snapshot: Snapshot) =>
  h.header.class("mast").children(
    h.div.class("brand").children(h.h1("Kitchen"), h.p(longDate(snapshot.day) + " · Milan")),
    h.div.class("mast-end").children(
      h.nav
        .class("jump")
        .attr("aria-label", "Sections")
        .children(Arr.map(sections, ([href, text]) => h.a.attr("href", href).children(text))),
      Pill(h, "Read-only"),
      Pill(h, "Rev " + snapshot.revision),
    ),
  );

const Footer = (h: H) =>
  h.footer
    .class("foot")
    .children(
      h.p("Read-only snapshot of Kitchen. Change stock, meals and targets through Chef and Coach."),
      h.p(
        "Low: usable stock of a food in one unit, unexpired and already received, is above zero but below one serving of a saved recipe. Expiring: within two days.",
      ),
    );

/** The whole dashboard, rendered once on the server. It has no messages and ships no script. */
export const DashboardPage = Html.component({
  name: "KitchenDashboard",
  props: K.Dashboard,
  model: S.Struct({}),
  message: S.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    h.div
      .class("page")
      .children(
        Masthead(h, h.props),
        h.main
          .class("band")
          .children(Nutrition(h, h.props), Meals(h, h.props), Inventory(h, h.props.inventory)),
        Footer(h),
      ),
});
