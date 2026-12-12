# Kitchen integration tests

The Alchemy stack is `Kitchen`, stage `test`, using the personal Cloudflare profile. Its Worker is `kitchen-kitchenworker-test-4amdwqajenhlmc47`. Its own EU Durable Object namespace stores the test aggregate and event log. Both roles use that single test kitchen. The logical binding name `PersonalKitchen.Domain` is reused across stages, but each Worker has its own physical namespace. There is no shared application database. Use synthetic data only. Test history persists, so choose new ids for new scenarios.

| Role  | Private Executor app | Direct MCP URL                                                                   | Secret field  |
| ----- | -------------------- | -------------------------------------------------------------------------------- | ------------- |
| Chef  | `kitchen-chef-test`  | `https://kitchen-kitchenworker-test-4amdwqajenhlmc47.ciao-d0a.workers.dev/mcp`   | `CHEF_TOKEN`  |
| Coach | `kitchen-coach-test` | `https://kitchen-kitchenworker-test-4amdwqajenhlmc47.ciao-d0a.workers.dev/coach` | `COACH_TOKEN` |

## Link the test bots

Use the test profile of each bot. Keep the existing live profiles, permissions and apps unchanged. Each test app packages its own skill and a snapshot of the corresponding generated MCP catalog. The app supplies the sessionless MCP headers and restricts credentials to its test hostname and bearer header.

1. In [Executor](https://app.executor.sh/), select Trapani's organization. Open **Apps → Kitchen Chef Test → Accounts → Your accounts → Connect new account**. Enter only the value of the matching field from the private VPS file `~/.config/kitchen/test.env` into the secure token field. Choose **Connect account** and name it `kitchen-chef-test`. Repeat with **Kitchen Coach Test** and `kitchen-coach-test`. Use a new account for each. Never paste secrets into chat or put them in a URL.
2. Open **Connections → New connection**. Name it `kitchen-chef-test`. In **Search apps**, enable only **Kitchen Chef Test**. In **Runs as**, if shown, select only that test account. Choose **Tools → All tools** for that one app. Leave events off. Click **Create connection**. Repeat for Coach with only **Kitchen Coach Test**. Never select Full access or grant the management app. These are two separate authorizations, even on one user login.
3. On each card choose **Connect** or **More actions → Copy MCP URL**. Put the resulting Executor URL in the matching bot's test MCP configuration. Use OAuth, select the matching organization and saved scope under **Access**, review approvals and approve. A bot with a second full-access grant can still reach other apps. Keep broad grants out of test profiles. The Cloudflare URLs above are the adapters' upstream endpoints.
4. Under **Connected agents**, verify the scope name on each authorization. From each bot, discover its own skill and tools. Chef should see 18 tools including RecordHomeMeal and no SetTargets. Coach should see 10 tools including SetTargets and no RecordHomeMeal, UpsertFood or SetLeftoverExpiry. Check GetFoods for `speck` on both and compare revisions before writing.

Executor documents [account linking](https://executor.sh/docs/connect-an-account) and [scoped OAuth connections](https://executor.sh/docs/mcp/scoped-connections). The management MCP can list scopes. Creation and authorization require the dashboard. No scoped URL exists until a connection is created.

## Test deployment and reference seed

The local state path is `.alchemy/state/Kitchen/test`. Keep it private. Do not copy production state, credentials or bindings. Reuse the private test env file, with distinct random role secrets, mode 0600. A missing file is a reason to provision new test credentials, never to fall back to another stage.

```sh
umask 077
unset CHEF_TOKEN COACH_TOKEN ALCHEMY_STAGE ALCHEMY_PROFILE
test -s "$HOME/.config/kitchen/test.env" || exit 1
pnpm ready
pnpm exec alchemy deploy --stage test --profile personal-default --env-file "$HOME/.config/kitchen/test.env" --dry-run
```

Check the plan and physical names. Only test resources may change. Run the same command without `--dry-run` and inspect the confirmation. Never adopt an existing resource. Check that the Worker has local Durable Object bindings, different namespace IDs from production and two secret bindings. Verify 401 with anonymous requests and swapped test credentials. If the origin changes, update the pinned host in the seeder and test adapters before use.

```sh
python3 tools/seed-foods.py
python3 tools/seed-foods.py --apply-test
python3 tools/seed-foods.py
```

The first and last commands preview missing gram entries. The write command is pinned to the test host and test secret file. It inserts only missing foods, checks each revision, then verifies each new row. Rerunning skips existing values, including manual corrections. On a conflict, read the current table and rerun. Use UpsertFood for deliberate replacements. The seed contains public reference values only. It never imports personal stock or recipes.

## Promotion requires explicit approval

- Get Leonardo's approval for publishing the branch, merging through review and deploying the reviewed code to production. Review the separate production plan and verify the existing namespace will be retained. Do not copy the test log.
- Refresh the live Executor adapters and skills from the new live role catalogs. Verify that only Chef can cook and that Coach can still read and set targets. Old catalogs must be replaced because the health check compares the exact tool list. Keep the test apps separate.
- Obtain approval for the reference data, especially proxy matches. Preview the missing gram rows using production GetFoods. After approval, submit only missing rows from the reviewed seed via production Chef UpsertFood with the current revision and distinct stable command ids. Verify each row. The test script cannot write to production.
- Authorize the real bots separately and verify scope isolation before any live logging. Importing inventory, diary or recipes is a separate decision. Leave the six non-GialloZafferano recipes untouched.
