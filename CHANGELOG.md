# Changelog

All notable changes to AstraTeam T3 Code are documented in this file.

Version numbering drops upstream T3 Code's leading `0.` and appends our own
patch slot: upstream `v0.1.16` releases as `v1.16.0`, with patch-series-only
re-releases at `v1.16.1`, `v1.16.2`, and so on.

## Unreleased

Based on upstream T3 Code `v0.1.16`.

- Patch `apps/mobile` for Plane (Plane logomark in Issue Tracker settings, hide
  Plane project UUIDs in Issues list/detail/edit screens).
- Support custom iOS bundle ID, Apple team, app name, opaque 1024×1024 `AT Core`
  icon, and Clerk OAuth callback scheme override (`withClerkCallbackScheme.cjs`),
  plus `scripts/ios-testflight` for one-command TestFlight uploads.

## v1.16.1 (2026-12-19)

Based on upstream T3 Code `v0.1.16`.

- Embed upstream's public T3 Connect configuration (`T3CODE_RELAY_URL` and
  public Clerk IDs from `.env.example`, still overridable via environment
  variables) into all Linux CLI/server and desktop builds so `t3 connect` and
  T3 Connect pairing work out of the box alongside direct `t3 pair`.

## v1.16.0 (2026-12-19)

Based on upstream T3 Code `v0.1.16`.

- Build standalone Linux (`x64` and `arm64`) server/CLI archives alongside
  macOS (`arm64`), Linux (`x64` and `arm64`), and Windows (`x64`) desktop
  installers with auto-updates pointed at `astrateam-net/t3code`.
- Allow signed and notarized macOS desktop builds without requiring a Clerk
  passkey provisioning profile.
- Include the full AstraTeam patch series: Coder browser editors, native Plane
  issue tracker integration, Kimi Code subscription limits and transcript usage,
  and external MCP tool controls (both as a user toggle under Settings → Labs
  and as a managed policy setting/limit).
