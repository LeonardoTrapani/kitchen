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
import * as Digest from "effect/crypto/Digest";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as S from "effect/Schema";
import * as Str from "effect/String";
import * as Base64 from "effect/encoding/Base64";
import { kitchenHandler } from "../src/mcp.ts";

export const password = Str.repeat("dash", 10);

export const tokens = {
  CHEF_TOKEN: Str.repeat("chef", 10),
  COACH_TOKEN: Str.repeat("coach", 10),
};

/** Role tokens plus an optional dashboard secret. Omit it to model an existing deployment. */
export const configWith = (dashboardPassword?: string) =>
  ConfigProvider.fromEnv({
    env:
      dashboardPassword === undefined
        ? tokens
        : { ...tokens, DASHBOARD_PASSWORD: dashboardPassword },
  });

export const local = Layer.mergeAll(
  KitchenModel.layer(handlers).pipe(Layer.provide(D.InMemory)),
  RuntimeContext.phantom,
  SecureRandom.layerWebCrypto,
  Digest.layerWebCrypto,
  Http.Platform,
  ConfigProvider.layer(configWith(password)),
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
    actor === "invalid" ? "bad" : tokens[actor === "coach" ? "COACH_TOKEN" : "CHEF_TOKEN"],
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

export const basic = (secret: string) => "Basic " + Base64.encode("kitchen:" + secret);

/** Requests /dashboard. An empty authorization sends no header. */
export const dashboard = Effect.fn("dashboard.get")(function* (
  authorization: string,
  method: "GET" | "POST",
) {
  const { fetch: handler } = yield* kitchenHandler;

  const headers: Record<string, string> = authorization === "" ? {} : { authorization };

  const request = new Request("https://kitchen.example/dashboard", { method, headers });

  const result = yield* handler.pipe(
    Effect.provideService(HttpServerRequest.HttpServerRequest, HttpServerRequest.fromWeb(request)),
  );

  const web = HttpServerResponse.toWeb(result);

  return {
    status: web.status,
    headers: web.headers,
    body: yield* Effect.promise(() => web.text()),
  };
}, Effect.scoped);
