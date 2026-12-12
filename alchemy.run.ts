import * as Cloudflare from "@alchemy.run/cloudflare";
import * as DomainCloudflare from "@alchemy.run/domain/Cloudflare";
import KitchenWorker from "@kitchen/server";
import * as Alchemy from "alchemy";
import * as Layer from "effect/Layer";
import * as Effect from "effect/Effect";

export default Alchemy.Stack(
  "Kitchen",
  {
    providers: Layer.mergeAll(Cloudflare.providers(), DomainCloudflare.providers()),
    state: Alchemy.localState(),
  },
  Effect.gen(function* () {
    const kitchen = yield* KitchenWorker;

    return { url: kitchen.url };
  }),
);
