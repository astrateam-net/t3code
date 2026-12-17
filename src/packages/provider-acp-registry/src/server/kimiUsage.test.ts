import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import { ProviderInstanceId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { AcpRegistrySettings } from "../settings.ts";
import { kimiRateModel, kimiUsageFormat, kimiUsageReader } from "./kimiUsage.ts";

const decodeSettings = Schema.decodeUnknownSync(AcpRegistrySettings);

describe("kimiRateModel", () => {
  it("maps Kimi Code model aliases to canonical Moonshot LiteLLM keys", () => {
    expect(kimiRateModel("kimi-code/k3.1-pro")).toBe("moonshot/kimi-k3.1-pro");
    expect(kimiRateModel("kimi-code/k3")).toBe("moonshot/kimi-k3");
    expect(kimiRateModel("kimi-code/k3-256k")).toBe("moonshot/kimi-k3");
    expect(kimiRateModel("kimi-code/kimi-k2.7-code")).toBe("moonshot/kimi-k2.7-code");
    expect(kimiRateModel("kimi-code/kimi-for-coding")).toBe("kimi-for-coding");
  });
});

describe("kimiUsageFormat", () => {
  it("parses metadata session id and per-step usage.record lines", () => {
    const state = kimiUsageFormat.state?.initial() ?? { sessionId: "" };
    expect(
      kimiUsageFormat.parseLine(
        JSON.stringify({
          type: "metadata",
          protocol_version: "1.5",
          created_at: 1797486847657,
        }),
        state,
      ),
    ).toEqual([]);
    expect(state.sessionId).toBe("kimi:1797486847657");

    const records = kimiUsageFormat.parseLine(
      JSON.stringify({
        type: "usage.record",
        agentId: "main",
        model: "kimi-code/k3.1-pro",
        usage: {
          inputOther: 4835,
          output: 54,
          inputCacheRead: 12288,
          inputCacheCreation: 128,
        },
        usageScope: "turn",
        time: 1797486851564,
      }),
      state,
    );

    expect(records).toEqual([
      {
        provider: "kimi",
        timestampMs: 1797486851564,
        model: "kimi-code/k3.1-pro",
        rateModel: "moonshot/kimi-k3.1-pro",
        sessionId: "kimi:1797486847657",
        totals: {
          uncachedInputTokens: 4835,
          cachedInputTokens: 12288,
          cacheCreationTokens: 128,
          outputTokens: 54,
          reasoningTokens: 0,
        },
        reportedCostUsd: null,
        speed: "standard",
        dedupeKey: JSON.stringify([
          "kimi",
          "kimi:1797486847657",
          "main",
          1797486851564,
          "kimi-code/k3.1-pro",
          4835,
          12288,
          128,
          54,
        ]),
      },
    ]);
  });

  it("ignores zero-token records, malformed lines, and unrelated wire events", () => {
    const state = kimiUsageFormat.state?.initial() ?? { sessionId: "" };
    expect(kimiUsageFormat.parseLine("{not-json", state)).toEqual([]);
    expect(
      kimiUsageFormat.parseLine(
        JSON.stringify({ type: "turn.ended", agentId: "main", turnId: 0 }),
        state,
      ),
    ).toEqual([]);
    expect(
      kimiUsageFormat.parseLine(
        JSON.stringify({
          type: "usage.record",
          model: "kimi-code/kimi-for-coding",
          time: 1797486851564,
          usage: { inputOther: 0, output: 0, inputCacheRead: 0, inputCacheCreation: 0 },
        }),
        state,
      ),
    ).toEqual([]);
  });
});

it.layer(NodeServices.layer)("kimiUsageReader.directories", (it) => {
  it.effect(
    "returns Kimi Code sessions directory for Kimi instances and none for other ACP agents",
    () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        if (kimiUsageReader.kind !== "transcripts") {
          throw new Error("Expected transcripts reader");
        }

        const registryDirs = yield* kimiUsageReader.directories(
          {
            instanceId: ProviderInstanceId.make("acpRegistry_kimi_code"),
            config: decodeSettings({ source: "registry", agentId: "kimi-code" }),
            environment: { HOME: "/home/dev" },
            configured: true,
          },
          { awaitRefresh: false },
        );
        expect(registryDirs).toEqual([
          { dir: path.resolve("/home/dev/.kimi-code/sessions"), fileName: "wire.jsonl" },
        ]);

        const customHomeDirs = yield* kimiUsageReader.directories(
          {
            instanceId: ProviderInstanceId.make("acpRegistry_kimi_code"),
            config: decodeSettings({
              source: "local",
              commandPath: "/usr/local/bin/kimi",
              commandArgs: ["acp"],
            }),
            environment: { HOME: "/home/dev", KIMI_CODE_HOME: "/data/kimi" },
            configured: true,
          },
          { awaitRefresh: false },
        );
        expect(customHomeDirs).toEqual([
          { dir: path.resolve("/data/kimi/sessions"), fileName: "wire.jsonl" },
        ]);

        const otherAcpDirs = yield* kimiUsageReader.directories(
          {
            instanceId: ProviderInstanceId.make("acpRegistry_goose"),
            config: decodeSettings({ source: "registry", agentId: "goose" }),
            environment: { HOME: "/home/dev" },
            configured: true,
          },
          { awaitRefresh: false },
        );
        expect(otherAcpDirs).toEqual([]);
      }),
  );
});
