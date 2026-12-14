import * as Cloudflare from "@alchemy.run/cloudflare";
import * as DomainCloudflare from "@alchemy.run/domain/Cloudflare";
import { KitchenModel, handlers } from "@kitchen/domain";
import * as Http from "alchemy/Http";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Digest from "effect/crypto/Digest";
import { kitchenHandler } from "./mcp.ts";

export default class KitchenWorker extends Cloudflare.Worker<KitchenWorker>()(
  "KitchenWorker",
  {
    main: import.meta.url,
    compatibility: { flags: ["nodejs_compat"] },
    env: { CHEF_TOKEN: Config.Redacted("CHEF_TOKEN"), COACH_TOKEN: Config.Redacted("COACH_TOKEN") },
  },
  Effect.gen(function* () {
    const model = KitchenModel.layer(handlers).pipe(
      Layer.provide(
        DomainCloudflare.layerDurableObjects({ jurisdiction: "eu", locationHint: "weur" }),
      ),
      Layer.provide(SecureRandom.layerWebCrypto),
    );

    const services = yield* Layer.build(
      Layer.mergeAll(model, Http.Platform, SecureRandom.layerWebCrypto, Digest.layerWebCrypto),
    );

    const { fetch: handler } = yield* kitchenHandler.pipe(Effect.provide(services), Effect.orDie);

    return { fetch: handler.pipe(Effect.provide(services)) };
  }),
) {}
