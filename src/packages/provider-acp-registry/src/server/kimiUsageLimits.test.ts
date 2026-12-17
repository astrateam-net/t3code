import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import {
  kimiApiBaseUrl,
  kimiCliCandidates,
  kimiUsageWindows,
  readKimiManagedProviderConfig,
  readKimiUsageLimits,
  resolveKimiCodeAuthTarget,
} from "./kimiUsageLimits.ts";

const testLayer = Layer.mergeAll(NodeServices.layer, NodeCrypto.layer);

describe("kimiCliCandidates", () => {
  it("recognizes registry agents and local launchers", () => {
    expect(
      kimiCliCandidates({
        source: "registry",
        agentId: "kimi-code",
        commandPath: "",
        commandArgs: [],
      }),
    ).toEqual(["kimi-code"]);
    expect(
      kimiCliCandidates({ source: "registry", agentId: "kimi", commandPath: "", commandArgs: [] }),
    ).toEqual(["kimi-legacy"]);
    expect(
      kimiCliCandidates({
        source: "local",
        agentId: "kimi-code",
        commandPath: "/usr/local/bin/kimi",
        commandArgs: ["acp"],
      }),
    ).toEqual(["kimi-code", "kimi-legacy"]);
    expect(
      kimiCliCandidates({
        source: "registry",
        agentId: "other-agent",
        commandPath: "",
        commandArgs: [],
      }),
    ).toBeUndefined();
  });
});

describe("readKimiManagedProviderConfig", () => {
  it("extracts managed kimi-code OAuth config and ignores empty api_key", () => {
    const config = readKimiManagedProviderConfig(`
default_model = "kimi-code/kimi-for-coding"

[[hooks]]
event = "Stop"
command = "echo ok"

[providers."managed:kimi-code"]
base_url = "https://api.kimi.ai/coding/v1"
type = "kimi"
api_key = ""

[providers."managed:kimi-code".oauth]
storage = "file"
key = "kimi-code-env-0e4f99c69cc27850"
oauth_host = "https://auth.kimi.ai"

[models."kimi-code/kimi-for-coding"]
capabilities = [
  "thinking",
  "tool_use",
]
`);
    expect(config).toEqual({
      hasOAuth: true,
      baseUrl: "https://api.kimi.ai/coding/v1",
      oauthHost: "https://auth.kimi.ai",
      oauthStorage: "file",
    });
  });

  it("detects API-key configurations and inline tables", () => {
    expect(
      readKimiManagedProviderConfig(`
[providers."managed:kimi-code"]
api_key = "sk-kimi-example"
`),
    ).toMatchObject({ hasApiKey: true, hasOAuth: false });

    expect(
      readKimiManagedProviderConfig(`
[providers."managed:kimi-code"]
base_url = "https://api.kimi.ai/coding/v1"
oauth = { storage = "file", oauth_host = "https://auth.kimi.ai" }
`),
    ).toEqual({
      hasOAuth: true,
      baseUrl: "https://api.kimi.ai/coding/v1",
      oauthHost: "https://auth.kimi.ai",
      oauthStorage: "file",
    });
  });

  it("throws on malformed TOML", () => {
    expect(() => readKimiManagedProviderConfig("[providers.broken\n")).toThrow();
    expect(() => readKimiManagedProviderConfig('base_url = "unterminated')).toThrow();
  });
});

describe("kimiApiBaseUrl", () => {
  it("requires HTTPS except for explicit loopback in tests", () => {
    expect(kimiApiBaseUrl("https://api.kimi.ai/coding/v1/")).toBe("https://api.kimi.ai/coding/v1");
    expect(kimiApiBaseUrl("http://api.kimi.ai/coding/v1")).toBeUndefined();
    expect(kimiApiBaseUrl("https://user:pass@api.kimi.ai/coding/v1")).toBeUndefined();
    expect(kimiApiBaseUrl("http://127.0.0.1:9999/v1")).toBeUndefined();
    expect(kimiApiBaseUrl("http://127.0.0.1:9999/v1", { allowLoopbackHttp: true })).toBe(
      "http://127.0.0.1:9999/v1",
    );
  });
});

it.layer(testLayer, { excludeTestServices: true })("kimiUsageLimits", (it) => {
  it.effect("matches Kimi Code's credential slot hash for api.kimi.ai / auth.kimi.ai", () =>
    Effect.gen(function* () {
      const target = yield* resolveKimiCodeAuthTarget(
        {
          hasOAuth: true,
          baseUrl: "https://api.kimi.ai/coding/v1",
          oauthHost: "https://auth.kimi.ai",
        },
        {},
      );
      expect(target.slot).toBe("kimi-code-env-0e4f99c69cc27850");
    }),
  );

  it.effect(
    "maps named ratios, ignores month_code breakdown, and handles remaining-only fallback",
    () =>
      Effect.gen(function* () {
        const windows = yield* kimiUsageWindows({
          limits: [
            {
              window: { duration: 300, timeUnit: "TIME_UNIT_MINUTE" },
              detail: { limit: "100", remaining: "100", resetTime: "2026-12-17T08:41:30Z" },
            },
            {
              window: { duration: 10080, timeUnit: "TIME_UNIT_MINUTE" },
              detail: { limit: "100", remaining: "75", resetTime: "2026-12-24T00:00:00Z" },
            },
          ],
          usages: {
            limit_5h: { used_ratio: 0, reset_time: "2026-12-17T08:41:30Z" },
            limit_month_total: { used_ratio: 0.132, reset_time: "2027-01-16T00:00:00Z" },
            limit_month_code: { used_ratio: 0.1314, reset_time: "2027-01-16T00:00:00Z" },
          },
        });
        expect(windows).toEqual([
          {
            id: "limit_5h",
            label: "5-hour",
            kind: "session",
            usedPercent: 0,
            resetsAt: "2026-12-17T08:41:30.000Z",
            windowDurationMins: 300,
          },
          {
            id: "limit_month_total",
            label: "Monthly",
            kind: "monthly",
            usedPercent: 13.2,
            resetsAt: "2027-01-16T00:00:00.000Z",
          },
          {
            id: "limit_7d",
            label: "Weekly",
            kind: "weekly",
            usedPercent: 25,
            resetsAt: "2026-12-24T00:00:00.000Z",
            windowDurationMins: 10080,
          },
        ]);
      }),
  );

  it.effect("reads live windows, externalUsage, and fingerprint with explicit User-Agent", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const home = yield* fs.makeTempDirectoryScoped();
      const kimiHome = path.join(home, ".kimi-code");
      yield* fs.makeDirectory(path.join(kimiHome, "credentials"), { recursive: true });
      yield* fs.writeFileString(
        path.join(kimiHome, "config.toml"),
        `[providers."managed:kimi-code"]\nbase_url = "https://api.kimi.ai/coding/v1"\napi_key = ""\n[providers."managed:kimi-code".oauth]\nstorage = "file"\noauth_host = "https://auth.kimi.ai"\n`,
      );
      yield* fs.writeFileString(
        path.join(kimiHome, "credentials", "kimi-code-env-0e4f99c69cc27850.json"),
        JSON.stringify({
          access_token: "tok-live",
          expires_at: Math.floor(Date.parse("2100-01-01T00:00:00.000Z") / 1000),
        }),
      );

      const seenHeaders: Array<string | undefined> = [];
      const fakeHttp = HttpClient.make((request) => {
        seenHeaders.push(request.headers["user-agent"]);
        if (request.url.endsWith("/me")) {
          return Effect.succeed(
            HttpClientResponse.fromWeb(
              request,
              new Response(JSON.stringify({ user_id: "user-42" })),
            ),
          );
        }
        return Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response(
              JSON.stringify({
                usages: {
                  limit_5h: { used_ratio: 0.19, reset_time: "2026-12-17T08:41:30Z" },
                  limit_month_total: { used_ratio: 0.36, reset_time: "2027-01-16T00:00:00Z" },
                },
              }),
            ),
          ),
        );
      });

      const limits = yield* readKimiUsageLimits({
        candidates: ["kimi-code", "kimi-legacy"],
        environment: { HOME: home },
      }).pipe(Effect.provideService(HttpClient.HttpClient, fakeHttp));

      expect(seenHeaders.every((ua) => ua?.startsWith("KimiCLI/"))).toBe(true);
      expect(limits.unavailable).toBeUndefined();
      expect(limits.credentialFingerprint).toMatch(/^[a-f0-9]{64}$/);
      expect(limits.externalUsage).toEqual({
        label: "Manage usage",
        url: "https://www.kimi.com/membership/subscription?tab=quota",
      });
      expect(limits.windows).toEqual([
        {
          id: "limit_5h",
          label: "5-hour",
          kind: "session",
          usedPercent: 19,
          resetsAt: "2026-12-17T08:41:30.000Z",
          windowDurationMins: 300,
        },
        {
          id: "limit_month_total",
          label: "Monthly",
          kind: "monthly",
          usedPercent: 36,
          resetsAt: "2027-01-16T00:00:00.000Z",
        },
      ]);
    }),
  );

  it.effect("reports expired sign-in without writing or mutating credentials", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const home = yield* fs.makeTempDirectoryScoped();
      const kimiHome = path.join(home, ".kimi-code");
      yield* fs.makeDirectory(path.join(kimiHome, "credentials"), { recursive: true });
      const credPath = path.join(kimiHome, "credentials", "kimi-code.json");
      const raw = JSON.stringify({ access_token: "expired-tok", expires_at: 1 });
      yield* fs.writeFileString(credPath, raw);

      const neverCalled = HttpClient.make(() => Effect.die(new Error("should not call HTTP")));
      const limits = yield* readKimiUsageLimits({
        candidates: ["kimi-code"],
        environment: { HOME: home },
      }).pipe(Effect.provideService(HttpClient.HttpClient, neverCalled));

      expect(limits.windows).toEqual([]);
      expect(limits.unavailable?.reason).toBe("unsupported");
      expect(limits.unavailable?.message).toContain("expired");
      expect(yield* fs.readFileString(credPath)).toBe(raw);
    }),
  );
});
