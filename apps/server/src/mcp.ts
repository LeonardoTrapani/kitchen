import * as Mac from "effect/crypto/Mac";
import * as DomainAi from "@alchemy.run/domain/Ai";
import { KitchenApi, chefTools, coachTools, type Tool } from "@kitchen/domain";
import { McpProtocol, McpServer } from "effect/ai";
import * as Layer from "effect/Layer";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import * as Config from "effect/Config";
import { dashboardRoute } from "./dashboard/route.ts";

const endpoint = (path: "/mcp" | "/coach", expose: ReadonlyArray<Tool>) =>
  DomainAi.toMcp(KitchenApi, { expose }).pipe(
    Layer.provide(
      McpServer.layerHttpRequestScoped({
        name: "kitchen",
        version: "1.0.0",
        path,
        protocols: [McpProtocol.v2026_07_28],
      }),
    ),
  );

const encoder = new TextEncoder();

const chefRoutes = endpoint("/mcp", chefTools);

const coachRoutes = endpoint("/coach", coachTools);

export const kitchenHandler = Effect.gen(function* () {
  const chef = yield* Config.Redacted("CHEF_TOKEN").pipe(Effect.map(Redacted.value));
  const coach = yield* Config.Redacted("COACH_TOKEN").pipe(Effect.map(Redacted.value));

  if (chef === coach || chef.length < 32 || coach.length < 32)
    return yield* Effect.die("Provide distinct kitchen tokens of at least 32 characters.");
  // Independent registries prevent a tool registered for Chef leaking to Coach.
  const forChef = yield* HttpRouter.toHttpEffect(chefRoutes);
  const forCoach = yield* HttpRouter.toHttpEffect(coachRoutes);
  const dashboard = yield* dashboardRoute([chef, coach]);

  const fetch = Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const path = new URL(request.url, "https://localhost").pathname;

    if (path === "/dashboard") return yield* dashboard.serve;

    const token = path === "/mcp" ? chef : coach;

    if (
      (path !== "/mcp" && path !== "/coach") ||
      !Mac.timingSafeEqual(
        encoder.encode("Bearer " + token),
        encoder.encode(request.headers.authorization ?? ""),
      )
    )
      return HttpServerResponse.empty({ status: 401 });

    return yield* path === "/mcp" ? forChef : forCoach;
  });

  return { fetch };
});
