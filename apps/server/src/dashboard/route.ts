import { HtmlServer } from "@effect/ui/html";
import { readDashboard } from "@kitchen/domain";
import * as Config from "effect/Config";
import * as Digest from "effect/crypto/Digest";
import * as Mac from "effect/crypto/Mac";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Base64 from "effect/encoding/Base64";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Redacted from "effect/Redacted";
import { DashboardPage } from "./Page.ts";
import { styles } from "./styles.ts";

// Milan's IANA zone is Europe/Rome.
const milan = DateTime.zoneMakeNamedUnsafe("Europe/Rome");

const encoder = new TextEncoder();

const username = "kitchen";

// A static envelope: the page has no script, so the client never adopts the rendered state.
const document = (page: HtmlServer.Rendered<unknown>) =>
  '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width, initial-scale=1">' +
  '<meta name="robots" content="noindex, nofollow"><title>Kitchen</title><style>' +
  styles +
  "</style></head><body>" +
  page.html +
  "</body></html>";

// The page carries no script: the CSP admits only the stylesheet above, by hash.
const policy = Effect.gen(function* () {
  const digest = yield* Digest.Digest;
  const hash = yield* digest.digest(Digest.sha256, encoder.encode(styles));

  return (
    "default-src 'none'; style-src 'sha256-" +
    Base64.encode(hash) +
    "'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
  );
});

const unavailable = { serve: Effect.succeed(HttpServerResponse.empty({ status: 401 })) };

/**
 * GET /dashboard behind HTTP Basic auth, user `kitchen`, with the optional DASHBOARD_PASSWORD
 * secret. Without it, or with it empty, the path answers like any unknown path. It only reads the aggregate.
 */
export const dashboardRoute = Effect.fn("dashboardRoute")(function* (
  tokens: ReadonlyArray<string>,
) {
  // An unset or empty secret disables the page and adds no binding at deploy.
  const secret = yield* Config.Redacted("DASHBOARD_PASSWORD").pipe(
    Config.withDefault(Redacted.make("")),
  );

  const password = Redacted.value(secret);

  if (password === "") return unavailable;

  if (password.length < 32 || tokens.includes(password))
    return yield* Effect.die(
      "Provide a DASHBOARD_PASSWORD of at least 32 characters, distinct from the role tokens.",
    );

  const expected = encoder.encode("Basic " + Base64.encode(username + ":" + password));

  const csp = yield* policy;

  const headers = {
    "cache-control": "no-store",
    "content-security-policy": csp,
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "x-robots-tag": "noindex, nofollow",
  };

  const serve = Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;

    if (!Mac.timingSafeEqual(expected, encoder.encode(request.headers.authorization ?? "")))
      return HttpServerResponse.empty({
        status: 401,
        headers: { ...headers, "www-authenticate": 'Basic realm="Kitchen", charset="UTF-8"' },
      });

    if (request.method !== "GET")
      return HttpServerResponse.empty({ status: 405, headers: { ...headers, allow: "GET" } });

    const now = yield* DateTime.now;
    const day = now.pipe(DateTime.setZone(milan), DateTime.formatIsoDate);
    const snapshot = yield* readDashboard(day);
    const page = yield* HtmlServer.renderToHtml(DashboardPage, snapshot);

    return HttpServerResponse.text(document(page), {
      contentType: "text/html; charset=utf-8",
      headers,
    });
  });

  return { serve };
});
