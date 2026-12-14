# Kitchen integration tests

The Alchemy stack is `Kitchen`, stage `test`, using the personal Cloudflare profile. Its Worker is `kitchen-kitchenworker-test-4amdwqajenhlmc47`. Its own EU Durable Object namespace stores the test aggregate and event log. Both roles use that single test kitchen. The logical binding name `PersonalKitchen.Domain` is reused across stages, but each Worker has its own physical namespace. There is no shared application database. Use synthetic data only. Test history persists, so choose new ids for new scenarios.

| Role  | Private Executor app | Direct MCP URL                                                                   | Secret field  |
| ----- | -------------------- | -------------------------------------------------------------------------------- | ------------- |
| Chef  | `kitchen-chef-test`  | `https://kitchen-kitchenworker-test-4amdwqajenhlmc47.ciao-d0a.workers.dev/mcp`   | `CHEF_TOKEN`  |
| Coach | `kitchen-coach-test` | `https://kitchen-kitchenworker-test-4amdwqajenhlmc47.ciao-d0a.workers.dev/coach` | `COACH_TOKEN` |

## Use the shared Executor connection

All bots use the existing `executor` connection for `trapani-s-organization` with **Full access**. The configured MCP URL is `https://executor.sh/trapani-s-organization/mcp`. Keep that connection in place. There is no per-bot connection, OAuth grant, tool selection or token to distribute. The Cloudflare URLs above are upstream routes used by the adapters.

The apps stay private to the shared Executor user. Once linked, both apps are visible to every bot on that login. Each bot's profile chooses which app it should use. Either bot could invoke the other app, so the profile rule alone does not enforce bot identity. Kitchen enforces the tool list for each route with a separate token. Both adapters pin credentials to the test host and the bearer header.

### Link once per app

1. In [Executor](https://app.executor.sh/), use the shared login and select Trapani's organization. Open **Apps → Kitchen Chef Test → Accounts → Your accounts → Connect new account**. An active secure account link opens the form directly.
2. Enter only the value of `CHEF_TOKEN` from the private VPS file `~/.config/kitchen/test.env`. Click **Connect account**. Naming the saved account is optional.
3. Repeat for **Kitchen Coach Test** with `COACH_TOKEN` from the same test file. Keep the two credentials distinct. Never enter them in chat, client URLs, logs or source code.

Executor's [account forms](https://executor.sh/docs/connect-an-account) link each account to its app. The existing [Full access connection](https://executor.sh/docs/mcp/scoped-connections) includes the apps automatically. Leave the Connections page unchanged. The two test apps have separate skills and catalogs. Keep both live apps and all production credentials untouched during testing.

### Verify through Executor

- Start a fresh Executor discovery request on the shared connection. Search the `kitchen-chef-test` and `kitchen-coach-test` namespaces. Both should be visible in the same session. A 409 `AccountRequired` means the matching account still needs linking on this user.
- Chef should expose 18 tools including `Kitchen_RecordHomeMeal_send` and no `Kitchen_SetTargets_send`. Coach should expose 10 tools including `Kitchen_SetTargets_send` and no `Kitchen_RecordHomeMeal_send`, `Kitchen_UpsertFood_send` or `Kitchen_SetLeftoverExpiry_send`. Verify exclusions by inspecting the tool lists.
- Call `Kitchen_GetFoods_ask` with `{"input":{"food":"speck"}}` on both apps. Compare revisions and results. A direct Worker call checks the route and token only. It cannot confirm that an Executor account is linked.

## Test deployment and reference seed

The local state path is `.alchemy/state/Kitchen/test`. Keep it private. Do not copy production state, credentials or bindings. Reuse the private test env file, with distinct random role secrets, mode 0600. A missing file is a reason to provision new test credentials, never to fall back to another stage.

```sh
umask 077
unset CHEF_TOKEN COACH_TOKEN DASHBOARD_PASSWORD ALCHEMY_STAGE ALCHEMY_PROFILE
test -s "$HOME/.config/kitchen/test.env" || exit 1
pnpm ready
pnpm exec alchemy deploy --stage test --profile personal-default --env-file "$HOME/.config/kitchen/test.env" --dry-run
```

Check the plan and physical names. Only test resources may change. Run the same command without `--dry-run` and inspect the confirmation. Never adopt an existing resource. Check that the Worker has local Durable Object bindings, different namespace IDs from production and two secret bindings, or three when the test env file sets the optional `DASHBOARD_PASSWORD`. Verify 401 with anonymous requests and swapped test credentials, including `/dashboard` with a role token. If the origin changes, update the pinned host in the seeder and test adapters before use.

```sh
python3 tools/seed-foods.py
python3 tools/seed-foods.py --apply-test
python3 tools/seed-foods.py
```

The first and last commands preview missing gram entries. The write command is pinned to the test host and test secret file. It inserts only missing foods, checks each revision, then verifies each new row. Rerunning skips existing values, including manual corrections. On a conflict, read the current table and rerun. Use UpsertFood for deliberate replacements. The seed contains public reference values only. It never imports personal stock or recipes.

## Promotion requires explicit approval

- Get Leonardo's approval for publishing the branch, merging through review and deploying the reviewed code to production. Review the separate production plan and verify the existing namespace will be retained. Do not copy the test log.
- Refresh the live Executor adapters and skills from the new live role catalogs. Verify that only Chef can cook and that Coach can still read and set targets. Old catalogs must be replaced because the health check compares the exact tool list. Keep the test apps separate.
- Obtain approval for the reference data, especially proxy matches. Preview the missing gram rows using production GetFoods. After approval, submit only missing rows from the reviewed seed via production Chef UpsertFood with the current revision and distinct stable command ids. Verify each row. Use `python3 tools/seed-foods.py --preview-production` first and only after explicit approval use `--apply-production`. These flags select the pinned production host and its own private env file. The default remains a test preview.
- After explicit production approval, link the two live apps to the same shared Executor login. Verify their route catalogs and profile instructions before live logging. Importing inventory, diary or recipes is a separate decision. Leave the six non-GialloZafferano recipes untouched.
