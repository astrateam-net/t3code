import { expandHomePath } from "@t3tools/provider-core/server/pathExpansion";
import {
  type ProviderUsageReader,
  parseTimestampMs,
  type TranscriptUsageFormat,
  tokenCount,
  totalTokens,
  type UsageRecord,
} from "@t3tools/provider-core/server/usage";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import type { AcpRegistrySettings } from "../settings.ts";
import { kimiCliCandidates } from "./kimiUsageLimits.ts";

const KimiScanState = Schema.Struct({ sessionId: Schema.mutableKey(Schema.String) });

const KimiUsageCounts = Schema.Struct({
  inputOther: Schema.optional(Schema.Unknown),
  output: Schema.optional(Schema.Unknown),
  inputCacheRead: Schema.optional(Schema.Unknown),
  inputCacheCreation: Schema.optional(Schema.Unknown),
});

const Entry = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("metadata"),
    created_at: Schema.optional(Schema.Number),
  }),
  Schema.Struct({
    type: Schema.Literal("usage.record"),
    agentId: Schema.optional(Schema.String),
    model: Schema.NonEmptyString,
    time: Schema.Union([Schema.Number, Schema.String]),
    usage: KimiUsageCounts,
  }),
]);
const decodeEntry = Schema.decodeUnknownOption(Entry);

/** Maps Kimi Code model aliases (e.g. `kimi-code/k3.1-pro`) to LiteLLM's `moonshot/` rate keys. */
export function kimiRateModel(model: string): string {
  const normalized = model.trim().toLowerCase();
  const slash = normalized.lastIndexOf("/");
  const bare = slash === -1 ? normalized : normalized.slice(slash + 1);
  if (/^kimi-k\d/.test(bare)) return `moonshot/${bare}`;
  if (/^k\d/.test(bare)) {
    const base = bare.replace(/-(?:256k|128k)$/u, "");
    return `moonshot/kimi-${base}`;
  }
  return bare;
}

function parseKimiTimeMs(value: number | string): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? Math.trunc(value) : null;
  }
  return parseTimestampMs(value);
}

function parseRecord(parsed: unknown, state: typeof KimiScanState.Type): readonly UsageRecord[] {
  const decoded = decodeEntry(parsed);
  if (Option.isNone(decoded)) return [];
  const entry = decoded.value;
  if (entry.type === "metadata") {
    if (
      entry.created_at !== undefined &&
      Number.isFinite(entry.created_at) &&
      entry.created_at > 0
    ) {
      state.sessionId = `kimi:${Math.trunc(entry.created_at)}`;
    }
    return [];
  }
  const timestampMs = parseKimiTimeMs(entry.time);
  if (timestampMs === null) return [];
  const model = entry.model.trim();
  if (model.length === 0) return [];
  const totals = {
    // Kimi Code's wire.jsonl usage.record counters are disjoint per-step totals.
    uncachedInputTokens: tokenCount(entry.usage.inputOther),
    cachedInputTokens: tokenCount(entry.usage.inputCacheRead),
    cacheCreationTokens: tokenCount(entry.usage.inputCacheCreation),
    outputTokens: tokenCount(entry.usage.output),
    reasoningTokens: 0,
  };
  if (totalTokens(totals) === 0) return [];
  const sessionId = state.sessionId || `kimi:${timestampMs}`;
  const rateModel = kimiRateModel(model);
  return [
    {
      provider: "kimi",
      timestampMs,
      model,
      rateModel,
      sessionId,
      totals,
      reportedCostUsd: null,
      speed: "standard",
      dedupeKey: JSON.stringify([
        "kimi",
        sessionId,
        entry.agentId ?? "main",
        timestampMs,
        model,
        totals.uncachedInputTokens,
        totals.cachedInputTokens,
        totals.cacheCreationTokens,
        totals.outputTokens,
      ]),
    },
  ];
}

export const kimiUsageFormat: TranscriptUsageFormat<typeof KimiScanState.Type> = {
  selectFields: {
    type: true,
    created_at: true,
    agentId: true,
    model: true,
    time: true,
    usage: {
      inputOther: true,
      output: true,
      inputCacheRead: true,
      inputCacheCreation: true,
    },
  },
  usageMarkers: ['"usage.record"', '"metadata"'],
  parseLine: (line, state) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      return [];
    }
    return parseRecord(parsed, state);
  },
  parseProjected: parseRecord,
  state: { initial: () => ({ sessionId: "" }), schema: KimiScanState },
};

export function kimiHome(
  environment: NodeJS.ProcessEnv,
  hostHome: string,
  platform: NodeJS.Platform,
): string {
  return (platform === "win32" ? environment.USERPROFILE : environment.HOME) || hostHome;
}

export const kimiUsageReader: ProviderUsageReader<AcpRegistrySettings, Path.Path> = {
  kind: "transcripts",
  provider: "kimi",
  format: kimiUsageFormat,
  rateModel: kimiRateModel,
  directories: Effect.fn("kimiUsageReader.directories")(function* ({ config, environment }) {
    if (config === undefined) return [];
    const candidates = kimiCliCandidates(config);
    if (candidates === undefined || !candidates.includes("kimi-code")) return [];
    const path = yield* Path.Path;
    const hostHome = yield* HostProcess.HomeDirectory;
    const platform = yield* HostProcess.Platform;
    const launchHome = kimiHome(environment, hostHome, platform);
    const configuredHome = environment.KIMI_CODE_HOME?.trim();
    const resolvedHome = configuredHome
      ? expandHomePath(configuredHome, launchHome)
      : path.join(launchHome, ".kimi-code");
    if (!path.isAbsolute(resolvedHome)) return [];
    return [{ dir: path.resolve(resolvedHome, "sessions"), fileName: "wire.jsonl" }];
  }),
};
