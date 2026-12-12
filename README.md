# Kitchen

One personal kitchen for Chef and Coach. Agents handle conversation, pictures, product lookup and checkout externally. This service owns stock, recipes, purchases and intake. It calls no language model or retailer.

## Run locally

Use Node 24.11.1+ and pnpm 12.23.0. Use a private working directory. Alchemy keeps local infrastructure state, bindings and development data under the ignored `.alchemy/` directory. Do not share that directory or reuse a test stage for real meals.

```sh
pnpm install --frozen-lockfile
umask 077
# On first setup only. Preserve credentials across restarts.
if [ ! -e .env ]; then
  printf 'CHEF_TOKEN=%s\nCOACH_TOKEN=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .env
fi
pnpm exec alchemy dev --stage personal
```

Connect to the printed origin with Streamable HTTP, sessionless MCP `2026-07-28`. Set the matching bearer token in the client's secret store. The Worker refuses identical tokens or tokens shorter than 32 characters. Clients limited to earlier sessionful versions need an adapter. Use a personal Cloudflare profile for a deployment. The local state store tracks infrastructure. The application stores each kitchen in a Durable Object with EU jurisdiction.

| Endpoint         | Access                                                             |
| ---------------- | ------------------------------------------------------------------ |
| `/mcp` · Chef    | All reads and writes                                               |
| `/coach` · Coach | All reads and meal writes, including the stock consumed by cooking |

The separate route registries share the same aggregate. A home meal consumes stock and records the first portion atomically. Queries read the current aggregate directly. A personal workload bounds the cost of reading the retained history. Reassess storage before supporting multiple households.

## Agent contract

Call `tools/list` for schemas. Names are `Kitchen_<command>_send` and `Kitchen_<query>_ask`. Use `{"input":{...}}` and add a top-level `commandId` for every write. Persist a stable id for each message and operation. Resend the exact same arguments on timeout. A successful response contains the original receipt. Use a new command id for a correction. Read the returned revision and pass `input.expectedRevision` when acting on a previous read. On conflict, refresh and reconcile.

- Use local calendar dates in Milan, lowercase food slugs and integer quantities in g, ml or pc. Keep units consistent. Use `GetRecipes` once for canonical ingredient ids. A food slug identifies an interchangeable ingredient. Lot ids identify specific packages.
- `ReceiveStock` accepts multiple actual lots or gifts. A photo only adds confirmed lots. For an approximate amount set `estimated` and confirm when it matters. For an entirely unknown quantity ask first. Optional nutrition includes a source, kcal, protein, carbs and fat in grams per 100 g, per 100 ml or per piece. Weigh dry pasta before cooking.
- `Inventory` reports current balances and open orders. The day filters future arrivals and evaluates expiry. This is not a historical snapshot. Missing expiry means unknown. Never infer food safety from a missing date. Use `AdjustLot` with the last revision and absolute remaining quantity for counts, opening, moving or discarding. Zero removes a package. A removal by someone else never changes intake.
- `GetCookingOptions` ranks by missing ingredients, estimated lots to confirm, rating, expiry within two days, variety over seven days and optional daily targets. Pass dislikes from the agent profile in `avoid`. The top three can include near misses. Check `missing`, `check` and dates before suggesting a meal. The ten initial recipes are personal GialloZafferano adaptations, with seasoning omitted and a default rank of seven unless preference is known. A recipe represents one serving. `SaveRecipe` replaces its full definition. Source links are references only.
- `ShoppingList` combines one serving per requested recipe and extra needs. Omitting both proposes three high-rated dinners. Check unknown ids and use `neededBy` for time-sensitive purchases. A cart and a confirmed order reduce what remains to buy, never what is available to cook. `SaveOrder` replaces the same cart id at checkout. On final delivery pass its order id to `ReceiveStock` with only the goods received, including substitutes. Missing goods return to the next shopping calculation. Use `CancelOrder` for a completely empty delivery.
- `RecordHomeMeal` takes a stable shared dish id, for example `2026-12-12-dinner-cacio`. Check the diary before logging the same meal from another bot. Distinct ids are distinct dishes. Explicit ingredients replace the whole recipe. Optional nutrition replaces label calculations for the whole cooked batch, useful when only part of an ingredient is eaten, such as egg yolks. The initial log id equals the dish id. Zero percent means prep. `RecordOutsideMeal` leaves stock untouched.
- `SetPortion` uses absolute percentages of the original dish. Reuse a log id to correct it, use a fresh id for a later serving. Only `me` enters the diary. `others` and `waste` account for leftovers. Zero cancels a share without undoing cooking. Corrections to raw counts use `AdjustLot` separately.
- `Diary` totals measured contributions. Treat any `unmeasured` entries as incomplete, including partial totals. Use `SetNutrition` to replace the original batch's nutrition with a sourced total. It updates every portion without withdrawing stock again.

## Example request

With a local Worker running, load the local tokens in a private shell and set `ORIGIN` to its printed origin.

```sh
. ./.env
curl --silent --show-error --fail-with-body "$ORIGIN/mcp" \
  -H "Authorization: Bearer $CHEF_TOKEN" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -H 'MCP-Protocol-Version: 2026-07-28' -H 'MCP-Method: tools/call' \
  -H 'MCP-Name: Kitchen_ShoppingList_ask' \
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}},"name":"Kitchen_ShoppingList_ask","arguments":{"input":{"day":"2026-12-12","recipes":["carbonara","cacio"]}}}}'
```

## Verification

Run `pnpm ready` for formatting, lint, type checks, tests and Knip. The HTTP tests run the generated MCP routes on Alchemy's in-memory platform, with fresh state per test. For a persistence check use a disposable Alchemy stage, submit a receipt, restart the same stage and resend it with the same command id. Expect one receipt and unchanged quantities.

The development-only Jev and whole-diff checks use a paid external model when a repository key is configured. Without it CI reports a warning and runs the offline suite. Keep real pantry data, credentials and diary entries out of source and test fixtures.
