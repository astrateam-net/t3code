// Exercise the packaged archive through policy validation, environment metadata,
// and T3's issueTrackers.list RPC from a fresh browser.
// The test stops at registration. It never needs a live Plane account.
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const { chromium } = createRequire(new URL("../lib/t3code/apps/web/package.json", import.meta.url))(
  "playwright",
);
const cwd = resolve(process.argv[2]);
const expectedVersion = process.argv[3];
const binary = resolve(cwd, "t3");
const env = {
  HOME: cwd,
  T3CODE_HOME: resolve(cwd, "home"),
  T3CODE_TELEMETRY_ENABLED: "false",
  PATH: "",
};

const policyPath = resolve(cwd, "policy.json");
writeFileSync(
  policyPath,
  JSON.stringify({
    schemaVersion: 1,
    organization: "AstraTeam",
    limits: {
      mcpExternalTools: false,
      telemetry: false,
      updates: { mode: "off" },
    },
  }),
);
execFileSync(binary, ["policy", "check", policyPath], {
  cwd,
  env,
  encoding: "utf8",
  timeout: 30000,
});
const connectHelp = execFileSync(binary, ["connect", "--help"], {
  cwd,
  env,
  encoding: "utf8",
  timeout: 30000,
});
if (connectHelp.includes("unavailable")) {
  throw new Error(`Expected T3 Connect public config to be embedded:\n${connectHelp}`);
}

const port = "47704";
const origin = `http://127.0.0.1:${port}`;
const server = spawn(binary, ["serve", "--host", "127.0.0.1", "--port", port, "--no-browser"], {
  cwd,
  env,
  stdio: "ignore",
});
const exited = once(server, "exit");
let browser;
try {
  let environment;
  for (let attempt = 0; ; attempt++) {
    if (server.exitCode !== null || attempt >= 60) throw new Error("Packaged server did not start");
    const response = await fetch(`${origin}/.well-known/t3/environment`, {
      signal: AbortSignal.timeout(1000),
    }).catch(() => undefined);
    if (response?.ok) {
      environment = await response.json();
      break;
    }
    await sleep(500);
  }
  if (expectedVersion && environment?.serverVersion !== expectedVersion) {
    throw new Error(
      `Expected serverVersion ${expectedVersion}, got ${String(environment?.serverVersion)}`,
    );
  }
  const { credential } = JSON.parse(
    execFileSync(binary, ["auth", "pairing", "create", "--json", "--ttl", "2m", "--label", "ci"], {
      cwd,
      env,
      encoding: "utf8",
      timeout: 30000,
    }),
  );
  browser = await chromium.launch();
  const page = await browser.newPage({ locale: "en-US" });
  await page.goto(`${origin}/pair#token=${encodeURIComponent(credential)}`);
  await page.waitForURL((url) => url.pathname !== "/pair", { timeout: 30000 });
  await page.goto(`${origin}/settings/source-control`);
  await page.getByRole("button", { name: "Toggle Plane details", exact: true }).waitFor();
  console.log("The packaged archive validated policy, version and Plane registration.");
} finally {
  server.kill("SIGKILL");
  await exited;
  await browser?.close();
}
