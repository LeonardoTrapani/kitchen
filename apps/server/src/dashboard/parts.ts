import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import type * as K from "@kitchen/contracts";

export type H = Html.H<never>;

export type Snapshot = K.Dashboard;

export type Tone = "herb" | "amber" | "alert" | "outline";

export type Fill = "ok" | "over" | "far" | "partial";

export const Pill = (h: H, text: string, tone?: Tone) =>
  h.span.class(tone === undefined ? "pill" : "pill " + tone).children(text);

/** A filled share of a track. Exact figures always sit next to it as text. */
export const Bar = (h: H, ratio: number, fill: Fill, size?: "thin" | "micro") =>
  h.svg
    .class(size === undefined ? "bar" : "bar " + size)
    .attrs({
      viewBox: "0 0 100 10",
      preserveAspectRatio: "none",
      "aria-hidden": "true",
    })
    .children(
      h.rect.class("track").attrs({ width: "100", height: "10" }),
      h.rect.class("fill " + fill).attrs({
        width: String(Math.round(Math.min(1, Math.max(0, ratio)) * 1000) / 10),
        height: "10",
      }),
    );

/** Eaten as a share of target. Carb and fat targets may be zero, so anything eaten fills the bar. */
export const share = (eaten: number, target: number) => {
  if (target > 0) return eaten / target;

  return eaten > 0 ? 1 : 0;
};

/** Over target is amber, more than 10% over is the alert colour, an incomplete diary is hatched. */
export const fillFor = (eaten: number, target: number, complete: boolean): Fill => {
  if (!complete) return "partial";

  if (eaten > target * 1.1) return "far";

  return eaten > target ? "over" : "ok";
};

/** A titled section. `head` lands beside the title: counts, targets and status pills. */
export const Card = <C extends View.Children<never>>(h: H, id: string, title: string, head: C) =>
  h.section
    .class("card")
    .attrs({ id, "aria-labelledby": id + "-title" })
    .children(
      h.div
        .class("card-head")
        .children(h.h2.attr("id", id + "-title").children(title))
        .children(head),
    );

export const Empty = (h: H, text: string, good?: boolean) =>
  h.p.class(good === true ? "empty good" : "empty").children(text);

export const More = <C extends View.Children<never>>(h: H, summary: string, ...content: C) =>
  h.details.children(h.summary(summary)).children(content);
