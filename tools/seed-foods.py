"""Insert missing gram references via MCP. Only the isolated test host is enabled."""
import argparse
import hashlib
import http.client
import json
import shlex
from pathlib import Path

HOST = "kitchen-kitchenworker-test-4amdwqajenhlmc47.ciao-d0a.workers.dev"
ENV = Path.home() / ".config/kitchen/test.env"
SEED = Path(__file__).resolve().parents[1] / "packages/domain/data/foods.seed.json"
VERSION = "2026-07-28"


def call(client, token, name, payload, command_id=None):
    args = {"input": payload}
    if command_id:
        args["commandId"] = command_id
    params = {
        "name": name,
        "arguments": args,
        "_meta": {
            "io.modelcontextprotocol/protocolVersion": VERSION,
            "io.modelcontextprotocol/clientCapabilities": {},
        },
    }
    message = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": params}
    headers = {
        "User-Agent": "KitchenSeed/1.0",
        "Authorization": "Bearer " + token,
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "MCP-Protocol-Version": VERSION,
        "MCP-Method": "tools/call",
        "MCP-Name": name,
    }
    client.request("POST", "/mcp", json.dumps(message), headers)
    response = client.getresponse()
    if response.status != 200:
        raise SystemExit(f"{name} failed with HTTP {response.status}")
    body = response.read().decode()
    messages = [line[5:] for line in body.splitlines() if line.startswith("data:")]
    for raw in messages or [body]:
        reply = json.loads(raw)
        if reply.get("id") != 1:
            continue
        result = reply.get("result", {})
        if not result.get("isError") and "structuredContent" in result:
            return result["structuredContent"]
    raise SystemExit(f"{name} failed. Recheck the revision and rerun to resume.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply-test", action="store_true", help="Write missing rows to test")
    args = parser.parse_args()
    entries = json.loads(SEED.read_text())
    if len(entries) != len({entry["food"] for entry in entries}):
        raise SystemExit("Duplicate food in seed")
    values = [field.partition("=")[2] for field in shlex.split(ENV.read_text(), comments=True)
              if field.startswith("CHEF_TOKEN=")]
    if len(values) != 1 or len(values[0]) < 32:
        raise SystemExit("Expected one Chef credential in the private test env file")
    token = values[0]
    client = http.client.HTTPSConnection(HOST, timeout=30)
    try:
        table = call(client, token, "Kitchen_GetFoods_ask", {})
        revision = table["revision"]
        existing = {row["food"] for row in table["foods"] if row["unit"] == "g"}
        pending = [entry for entry in entries if entry["food"] not in existing]
        print(f"test revision {revision}, {len(pending)} of {len(entries)} missing")
        if not args.apply_test:
            return
        for entry in pending:
            payload = {"entry": entry, "expectedRevision": revision}
            digest = hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()
            result = call(client, token, "Kitchen_UpsertFood_send", payload, "seed-" + digest)
            if result["reply"]["revision"] != revision + 1:
                raise SystemExit("Unexpected revision. Inspect GetFoods before retrying.")
            revision += 1
        check = call(client, token, "Kitchen_GetFoods_ask", {})
        rows = {r["food"]: r for r in check["foods"] if r["unit"] == "g"}
        for entry in pending:
            row = rows[entry["food"]]
            if row["nutrition"] != entry["per100g"] or row["matchedAs"] != entry["matchedAs"]:
                raise SystemExit(f"Verification failed for {entry['food']}")
        print(f"Verified {len(pending)} additions at revision {check['revision']}")
    finally:
        client.close()


if __name__ == "__main__":
    main()
