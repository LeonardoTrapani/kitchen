import { pipe } from "effect/Function";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as D from "@alchemy.run/domain";
import { KitchenModel, handlers } from "@kitchen/domain";
import * as Http from "alchemy/Http";
import { RuntimeContext } from "alchemy/RuntimeContext";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Redacted from "effect/Redacted";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as S from "effect/Schema";
import * as Str from "effect/String";
import { kitchenHandler } from "../src/mcp.ts";

const env = { CHEF_TOKEN: Str.repeat("chef", 10), COACH_TOKEN: Str.repeat("coach", 10) };

export const local = Layer.mergeAll(
  KitchenModel.layer(handlers).pipe(Layer.provide(D.InMemory)),
  RuntimeContext.phantom,
  SecureRandom.layerWebCrypto,
  Http.Platform,
  ConfigProvider.layer(ConfigProvider.fromEnv({ env })),
);

const protocol = "2026-07-28";

const json = S.fromJsonString(S.Json);

const RequestLine = S.Struct({
  name: S.String,
  input: S.optionalKey(S.JsonObject),
  commandId: S.optionalKey(S.String),
  as: S.optionalKey(S.Literals(["chef", "coach", "invalid"])),
});

export const call = Effect.fn("mcp.call")(function* (line: typeof RequestLine.Type) {
  const { fetch: handler } = yield* kitchenHandler;
  const list = line.name === "list";
  const actor = line.as ?? "chef";
  const path = actor === "coach" ? "/coach" : "/mcp";

  const bearer = Redacted.make(
    actor === "invalid" ? "bad" : env[actor === "coach" ? "COACH_TOKEN" : "CHEF_TOKEN"],
  );

  const method = list ? "tools/list" : "tools/call";

  const meta = {
    "io.modelcontextprotocol/protocolVersion": protocol,
    "io.modelcontextprotocol/clientCapabilities": {},
  };

  const input = line.input ?? {};
  const args = line.commandId !== undefined ? { input, commandId: line.commandId } : { input };
  const params = list ? { _meta: meta } : { name: line.name, arguments: args, _meta: meta };
  const body = yield* S.encodeEffect(json)({ jsonrpc: "2.0", id: 1, method, params });

  const routing = list ? {} : { "mcp-name": line.name };

  const request = new Request("https://kitchen.example" + path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-method": method,
      "mcp-protocol-version": protocol,
      ...routing,
      authorization: "Bearer " + Redacted.value(bearer),
    },
    body,
  });

  const result = yield* handler.pipe(
    Effect.provideService(HttpServerRequest.HttpServerRequest, HttpServerRequest.fromWeb(request)),
  );

  const web = HttpServerResponse.toWeb(result);
  const raw = yield* Effect.promise(() => web.text());

  const data = pipe(
    Str.split(raw, "\n"),
    Arr.findFirst(Str.startsWith("data: ")),
    Option.map(Str.slice(6)),
    Option.getOrElse(() => raw),
  );

  if (data === "") return { status: web.status, body: {} };

  return { status: web.status, body: yield* S.decodeEffect(json)(data) };
}, Effect.scoped);
