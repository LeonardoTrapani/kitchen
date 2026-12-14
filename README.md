# Kitchen

One personal kitchen for Chef and Coach. Agents handle conversation, pictures, product lookup and checkout externally. This service owns stock, recipes, purchases and intake. It calls no language model or retailer.

See the [isolated test stage and Executor setup](docs/test-stage.md) for bot evaluation.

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

| Endpoint         | Access                                                           |
| ---------------- | ---------------------------------------------------------------- |
| `/mcp` · Chef    | Recipes, shopping, inventory and meals. Reads Coach targets      |
| `/coach` · Coach | Sets targets, logs outside meals and corrects portions or macros |

The separate route registries share the same aggregate. A home meal consumes stock and records the first portion atomically. Queries read the current aggregate directly. A personal workload bounds the cost of reading the retained history. Reassess storage before supporting multiple households.

## Food dashboard

`GET /dashboard` serves one read-only HTML page for a person: nutrition across the top, then what to cook now beside the shopping list, then the inventory by fridge, pantry and freezer. The Worker renders it on the server with Effect UI. It ships no script, sets `Cache-Control: no-store` and a Content-Security-Policy that admits only its own stylesheet by hash, and performs no writes. The MCP routes and their tool lists are unchanged.

The page is off by default. Give each stage a separate random `DASHBOARD_PASSWORD` in its private environment. Sign in as `kitchen` with HTTP Basic authentication over HTTPS. The password grants no MCP access. The Worker rejects passwords shorter than 32 characters or equal to a role token. An unset or empty password leaves the page disabled.

For local development, run this once from the repository root after setting up the private `.env` file above.

```sh
umask 077
if ! grep -q '^DASHBOARD_PASSWORD=' .env; then
  printf 'DASHBOARD_PASSWORD=%s\n' "$(openssl rand -hex 32)" >> .env
fi
```

Each request reads the aggregate once and applies the same domain rules as the queries, for the current Milan date.

- **Today** is Diary: totals, the active plan and the signed balance, suppressed while any entry is unmeasured.
- **This week** runs Monday to Sunday. Each day so far shows its totals against that day's dated target and is marked as complete, partial (unmeasured entries), nothing logged or without a target. The week total is compared with the sum of daily targets only when every day so far has a target.
- **Cook now** ranks every saved recipe with GetCookingOptions, with no time or equipment limit. Ready recipes come first, then near misses ordered by fewest missing ingredients, keeping Kitchen's ranking on ties.
- **Shopping list** is the default ShoppingList: one serving of each of the three highest-rated recipes, with carts and confirmed orders already deducted, plus open household lines and orders.
- **Inventory** lists lots already received. A lot is expiring when its date is within two days. A food is **low** when its usable stock in one unit, meaning unexpired lots already received in any place, is above zero but below one serving of at least one saved recipe in the same unit. The page shows the largest such serving. Foods used by no recipe are never low.

## Hand off to agents

All bots share the existing `executor` MCP connection with Full access. Link each app's own route token once on the shared Executor user. The [test setup](docs/test-stage.md) uses `kitchen-chef-test` and `kitchen-coach-test`. Every bot can see both linked apps. Each bot's profile directs it to the correct skill and app. Kitchen checks the route token and restricts that route's tools, without identifying which bot called it. Keep tokens out of bot profiles.

| Agent | Skill                                          | Route  | First check                                        |
| ----- | ---------------------------------------------- | ------ | -------------------------------------------------- |
| Chef  | [kitchen-chef](skills/kitchen-chef/SKILL.md)   | /mcp   | Inventory is visible and SetTargets is absent      |
| Coach | [kitchen-coach](skills/kitchen-coach/SKILL.md) | /coach | SetTargets is visible and RecordHomeMeal is absent |

Try a read-only handoff first. Ask both agents for GetRecipes with id `cacio`. Expect one serving of 180 g dry pasta and 50 g cheese. The reference estimate is 869.3 kcal. The agents must agree on the same recipe revision before testing a write.

## From Coach to Chef

Alchemy generates the MCP tools from the same domain API using `DomainAi.toMcp`. Coach agrees a plan with the user, reads Diary for the revision and calls `Kitchen_SetTargets_send`. Example arguments for a synthetic kitchen follow.

```json
{
  "commandId": "example-plan-1",
  "input": {
    "expectedRevision": 0,
    "effectiveFrom": "2026-12-12",
    "target": { "kcal": 2100, "protein": 140, "carbs": 240, "fat": 65 }
  }
}
```

The plan starts on the specified Milan day and remains active until the next dated change. The same date replaces that change. A null target clears it from that date. No targets ship by default. Only Coach can change them.

Chef calls `Kitchen_GetCookingOptions_ask` with day and minutes. Diary and cooking suggestions share the plan and the signed balance after logged intake. Negative values mean the target was exceeded. Each choice shows remainingAfter for one personal serving. An incomplete diary suppresses the balance and all projections. Missing recipe nutrition suppresses that choice's projection. Estimates can still carry uncertainty.

Cookable dishes come first. Within each group, rank meals within the remaining calories first, followed by over-budget meals and then unknowns. Prefer fewer missing ingredients and fewer estimated lots. Balance preference, expiry and recent meals against calorie excess, protein shortfall and carb or fat excess. Each 20 kcal of combined gap costs one ranking point. This is a ranking heuristic. It does not change dietary targets. Chef can suggest a different portion and should flag any excess. The older optional query target is a fallback for kcal and protein only when no plan is active.

## Recipe data and nutrition

The [v1 recipes](packages/domain/data/recipes.v1.json) are the frozen initial state. Never change that file for an existing kitchen. Chef can load [ten more](packages/domain/data/recipes.extra.json) with Kitchen_ImportRecipes_send, passing input.expectedRevision from GetRecipes and a unique commandId. It emits one RecipeSaved event per new id. Repeating it preserves personal edits. Add future recipes with new ids to the optional collection or use SaveRecipe for a deliberate replacement. Keep quantities personal, with a working GialloZafferano reference. These are adaptations, so steps, portion sizes and macros may differ from the source.

The [food table](packages/domain/data/foods.json) contains sourced estimates, each per 100 g or per piece. Most are from [USDA FoodData Central SR Legacy](https://fdc.nal.usda.gov/download-datasets/). Each record links to the specific entry. Six foods use published Italian product data for pecorino, scamorza, pancetta, Carnaroli rice, guanciale and gnocchi. These are reference products. For gnocchi, 0.5 g fat is an upper bound. An egg represents 50 g edible whole egg, a garlic clove 3 g. Pasta and rice are dry, chicken is boneless skinless breast, shrimp are peeled, tuna is drained and beef is 85% lean. Butternut squash approximates zucca. Check the actual package when substitutions matter.

- GetRecipes estimates the listed raw serving independently of inventory. Pass id for individual contributions with source URLs, matchedAs descriptions and gramsPerPiece where applicable. Do not copy the source page's standard serving calories onto a personal recipe.
- GetCookingOptions combines the earliest usable package labels with references for unlabelled quantities and shortages. A shopping shortage remains a shortage. RecordHomeMeal still requires the actual stock and freezes the result on the dish. Changing a recipe or a reference later leaves that diary history intact.
- A whole-dish override takes priority. Use one for yolks only, discarded coating or fat left in the pan. An unmatched ingredient or unit goes in missingLabels. A partial estimate covers known quantities only. A complete estimate still has uncertainty.
- The tests compare the reference kcal against 4 kcal/g for protein and carbohydrate and 9 kcal/g for fat within 5% for this catalog. This detects transcription and unit errors. It cannot validate the composition of a particular meal.

## Food references and expiry corrections

Both agents can read `Kitchen_GetFoods_ask` with an optional exact food slug. Chef can use `Kitchen_UpsertFood_send` with a stable command id and the latest GetFoods revision. A synthetic example follows.

```json
{
  "commandId": "example-reference-1",
  "input": {
    "expectedRevision": 0,
    "entry": {
      "food": "sample-cheese",
      "matchedAs": "Synthetic cheese, as sold",
      "per100g": { "kcal": 300, "protein": 20, "carbs": 1, "fat": 24, "source": "synthetic label" }
    }
  }
}
```

Saved gram references override the default table for the same food and unit. Units remain distinct. A clove of garlic and 100 g of garlic have separate references. Lot labels take precedence. Existing dishes keep their original macros.

The [optional seed](packages/domain/data/foods.seed.json) has 75 rows from [CREA, Tabelle di composizione degli alimenti, 2019, L. Marletta and E. Camilli](https://alimentinutrizione.it/tabelle-di-composizione-degli-alimenti) and 30 from [USDA FoodData Central](https://fdc.nal.usda.gov/). Each entry cites its source. CREA lists available carbs, USDA generally reports total carbs. Trace amounts are represented as zero where marked. Use edible grams, excluding shells and bones. Check matchedAs for proxies, especially scamorza for provola and caciottina for primo sale. The USDA entries for impasto-pizza, ragu, ricotta-salata and porcini-secchi are branded examples. Tonnarelli uses dry egg pasta. For fresh weights use pasta-fresca or the actual label. Use package weights and labels to resolve ambiguity.

CREA [garlic 005000](https://alimentinutrizione.it/tabelle-nutrizionali/005000) reports 53 kcal, 8.4 g protein, 1 g available carbohydrate, 0.8 g fat and 4.3 g fibre per 100 g. It uses Southgate energy. Keep published values, including fibre-rich or alcoholic foods where a simple 4/4/9 calculation differs. The seed is applied explicitly and never runs on deployment.

Chef alone can call `Kitchen_SetLeftoverExpiry_send` with dish, expires and expectedRevision from Inventory. The expiry date is inclusive. Use null to clear a mistaken date. A date before cooking or a recorded serving is rejected. Outside meals and fully used dishes have no editable leftover.

## Agent contract

Call `tools/list` for schemas. Names are `Kitchen_<command>_send` and `Kitchen_<query>_ask`. Use `{"input":{...}}` and add a top-level `commandId` for every write. Persist a stable id for each message and operation. After a timeout the outcome is uncertain. Check state before replaying the identical request. A successful response contains the original receipt. Use a new command id for a correction. Always pass `input.expectedRevision` and re-read after each write. Closing a delivery emits two events. Check for a receipt even on HTTP 200. Kitchen rejections carry a code, currentRevision, written=false and a reason. The MCP framework separately reports CommandIdReused. Executor maps confirmed failures to isError=true with written=false, including command_id_reused. Re-read and reconcile before correcting the input. See both skills for recovery by code.

For food use exact slugs from GetFoods in orders, deliveries, recipes and home meals. Chef must UpsertFood first for a missing slug, even for labeled packages. Inventory with includeHistory=true includes recorded order closures, quantity differences by food and unit, lot waste and current waste portions across dates. Missing and extra lines show possible substitutions without assigning pairs. Legacy closures without delivery details are omitted. The food filter includes only matching lots, orders and dishes.

- Use local calendar dates in Milan, lowercase food slugs and integer quantities in g, ml or pc. Keep units consistent. Use `GetRecipes` once for canonical ingredient ids. Match receipt items to canonical recipe food ids and units after checking product identity, preparation and drained weight. A food slug identifies an interchangeable ingredient. Lot ids identify specific packages.
- `ReceiveStock` accepts multiple actual lots or gifts. A photo only adds confirmed lots. For an approximate amount set `estimated` and confirm when it matters. For an entirely unknown quantity ask first. Optional nutrition includes a source, kcal, protein, carbs and fat in grams per 100 g, per 100 ml or per piece. Weigh dry pasta before cooking.
- `Inventory` reports current balances and open orders. The day filters future arrivals and evaluates expiry. This is not a historical snapshot. Missing expiry means unknown. Never infer food safety from a missing date. Use `AdjustLot` with the last revision and absolute remaining quantity for counts, opening, moving or discarding. Zero removes a package. A removal by someone else never changes intake.
- `GetCookingOptions` uses the dated plan automatically. Pass dislikes from the agent profile in `avoid`. The top three can include near misses. Check `missing`, `check` and dates before suggesting a meal. The ten initial recipes are personal GialloZafferano adaptations, with seasoning omitted and a default rank of seven unless preference is known. A recipe represents one serving. `SaveRecipe` replaces its full definition. Source links are references only.
- `ShoppingList` combines one serving per requested recipe and extra needs. Omitting both proposes three high-rated dinners. Check unknown ids and use `neededBy` for time-sensitive purchases. A cart and a confirmed order reduce what remains to buy, never what is available to cook. `SaveOrder` replaces the same cart id at checkout. On final delivery pass its order id to `ReceiveStock` with only the goods received, including substitutes. Missing goods return to the next shopping calculation. Use `CancelOrder` for a completely empty delivery.
- Chef alone logs home cooking. `RecordHomeMeal` takes a stable shared dish id, for example `2026-12-12-dinner-cacio`. Check the diary for an existing dish before logging. Distinct ids are distinct dishes. Explicit ingredients replace the whole recipe. Optional nutrition replaces label calculations for the whole cooked batch, useful when only part of an ingredient is eaten, such as egg yolks. The initial log id equals the dish id. Zero percent means prep. `RecordOutsideMeal` leaves stock untouched.
- `SetPortion` uses absolute percentages of the original dish. Reuse a log id to correct it, use a fresh id for a later serving. Only `me` enters the diary. `others` and `waste` account for leftovers. Zero cancels a share without undoing cooking. Corrections to raw counts use `AdjustLot` separately.
- `Diary` totals measured contributions. Treat any `unmeasured` entries as incomplete, including partial totals. Use `SetNutrition` to replace the original batch's nutrition with a sourced total. It updates every portion without withdrawing stock again.

## Household items

Use `{"household":"scottex","unit":"pc","qty":1}` for one purchase unit in `ShoppingList.needs`, `SaveOrder.order.items` and `ReceiveStock.lots`. Count packs consistently. Food lines keep their existing format. Never combine both keys or add nutrition to household lines. An unknown food still returns `unknown_food`. Household ingredients return `non_food_item` and leave state unchanged.

`ShoppingList.household` lists explicit needs and open household lines. Its `qty` counts requested units, zero if omitted. Only `cart` and `incoming` due by `neededBy` reduce `buy`. Later quantities appear under `laterCart` and `later`. The food-only `missing` array feeds meal planning independently. Explicit household needs alone skip the default recipes.

SaveOrder replaces all lines for the same id. Receive household lines against a confirmed orderId only. Inventory retains them in the closed order's received, missing and extra lines. Only food creates lots. A household-only delivery emits just the closure event. Request missing supplies again as needed. Earlier food-only orders remain valid.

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

CI requires the TYPESAFE_API_KEY repository secret for Jev and pull request whole-diff checks. Missing credentials and provider failures fail CI. Local checks without credentials omit the paid analysis. Keep real pantry data, credentials and diary entries out of source and test fixtures.
