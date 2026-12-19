"use strict";

// When built under a custom iOS bundle ID, ClerkKit defaults its OAuth redirect
// to "<bundleId>://callback", which upstream's Clerk instance rejects. Read an
// explicit callback scheme from Info.plist (T3CodeClerkCallbackScheme) and pass
// it as Clerk.Options.RedirectConfig so ASWebAuthenticationSession catches it.

const fs = require("node:fs");
const path = require("node:path");
const { withDangerousMod } = require("expo/config-plugins");

const MARKER = "T3CodeClerkCallbackScheme";

function patchClerkBridge(projectRoot) {
  const bridgePath = fs.realpathSync(
    path.join(
      projectRoot,
      "node_modules/@clerk/expo-native-components/ios/ClerkNativeBridge.swift",
    ),
  );
  const source = fs.readFileSync(bridgePath, "utf8");
  if (source.includes(MARKER)) return;

  const target = `  private static func makeClerkOptions(proxyUrl: String?) -> Clerk.Options {
    let middleware = Clerk.Options.MiddlewareConfig(request: [ClerkExpoHeaderMiddleware()])
    guard let service = keychainService else {
      return .init(proxyUrl: proxyUrl, middleware: middleware, updateRequiredViewEnabled: updateRequiredViewEnabled)
    }
    return .init(
      keychainConfig: .init(service: service),
      proxyUrl: proxyUrl,
      middleware: middleware,
      updateRequiredViewEnabled: updateRequiredViewEnabled
    )
  }`;

  const replacement = `  private static func makeClerkOptions(proxyUrl: String?) -> Clerk.Options {
    let middleware = Clerk.Options.MiddlewareConfig(request: [ClerkExpoHeaderMiddleware()])
    let callbackScheme = (Bundle.main.object(forInfoDictionaryKey: "${MARKER}") as? String)?
      .trimmingCharacters(in: .whitespacesAndNewlines)
    let redirectConfig: Clerk.Options.RedirectConfig =
      if let scheme = callbackScheme, !scheme.isEmpty {
        .init(redirectUrl: "\\(scheme)://callback", callbackUrlScheme: scheme)
      } else {
        .init()
      }
    guard let service = keychainService else {
      return .init(
        proxyUrl: proxyUrl,
        redirectConfig: redirectConfig,
        middleware: middleware,
        updateRequiredViewEnabled: updateRequiredViewEnabled
      )
    }
    return .init(
      keychainConfig: .init(service: service),
      proxyUrl: proxyUrl,
      redirectConfig: redirectConfig,
      middleware: middleware,
      updateRequiredViewEnabled: updateRequiredViewEnabled
    )
  }`;

  if (!source.includes(target)) {
    throw new Error(`Could not find makeClerkOptions in ${bridgePath}`);
  }
  fs.writeFileSync(bridgePath, source.replace(target, replacement), "utf8");
}

module.exports = function withClerkCallbackScheme(config) {
  return withDangerousMod(config, [
    "ios",
    (cfg) => {
      patchClerkBridge(cfg.modRequest.projectRoot);
      return cfg;
    },
  ]);
};
