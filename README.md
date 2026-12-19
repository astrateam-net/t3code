# AstraTeam workspace integrations

Unofficial extensions for T3 Code. This project is independent of T3 Tools, Inc.

[![Web and server](https://github.com/astrateam-net/t3code/actions/workflows/frontend.yml/badge.svg?branch=main)](https://github.com/astrateam-net/t3code/actions/workflows/frontend.yml)
[![Release](https://img.shields.io/github/v/release/astrateam-net/t3code)](https://github.com/astrateam-net/t3code/releases/latest)

Open the active T3 Code project or file in a sibling Coder editor with one click
or your favorite editor shortcut. AstraTeam maintains this Quilt series over
[upstream T3 Code v0.1.16](https://github.com/pingdotgg/t3code/tree/v0.1.16).
The editor picker works with the stock server. Direct Plane access requires the
optional server build. Both use the upstream authentication and SSH flows.

## Plane issues

Open **Settings → Source control & issues → Issue trackers → Plane** on the
patched server. Enter the HTTPS API origin (your self-hosted site without a path,
or `https://api.plane.so`), workspace slug and a personal API key.
Use a dedicated account with the access you intend to give this environment.

Bind each T3 project to one standalone tracker account. Choose one or more
Plane projects from that workspace. Switching trackers replaces the binding.
The Issues page groups results from all linked T3 projects. No Git remote or
issue mirroring is required. Existing module selections remain readable.
Choose the whole project to enable edits across it.

Select Plane in Issues before using advanced search, since All sends search
text to every selected provider. Search by text, issue key or number. Prefix a
Plane expression with `pql:`, for example `pql: id = "OPS-42"`. Plane applies
the query and selected filters before pagination.

T3 can create issues, change titles and Markdown descriptions, update states,
manage labels and assignees, and post comments. Comments stay within the project.
Activity combines comments with state changes, closures, reopenings, title edits,
label changes and assignments from the latest 100 Plane activity records.
Description edits are omitted. If history is unavailable, comments remain visible.
T3 renders Plane descriptions and comments as Markdown. Edit content with
native attachments or mentions in Plane to preserve it. Refresh the issue
if a temporary image URL has expired. Agent writes require
`source-control:write` and the connected account's permissions. For a specific
issue across multiple projects, use its full Plane URL.

Agent links use stable Plane IDs. To unlink, pass the issue number, UUID or saved URL.
Plane lists may omit comment totals. In that case `list_issues` returns `null`
until a detail read or creation establishes the total. Observed totals expire
after one minute. The adapter shares concurrent reads and caches project metadata
per connection. It retries throttled reads at most twice within a five-second
wait budget and never replays writes automatically.

## Open in

On the primary environment at `https://t3code--WORKSPACE--OWNER.PROXY/`,
choose **code-server** or **VS Code Web**. The first click opens the current
folder or file and remembers that editor for this browser origin. The primary
button and T3's configurable **Open Favorite Editor** command
(`editor.openFavorite`) follow the selection even when the thread panel is hidden.
Choose a native editor to return to the native preference. Both web apps share
one command. They do not have individual keybindings.

The template must provide both sibling Coder apps with slugs `code-server`
and `vscode-web`. The client preserves the proxy suffix and port and passes
the absolute path as a single encoded folder or file parameter. Other connected
environments, direct LAN access and desktop retain their own editor behavior.

## Download

The [AstraTeam release](https://github.com/astrateam-net/t3code/releases/latest)
uses numeric versioning derived from upstream T3 Code (`v0.1.16` → `v1.16.0`,
with patch-series-only re-releases at `v1.16.1`, `v1.16.2`, and so on). Each
release ships complete standalone Linux server/CLI archives (`x64` and `arm64`),
desktop installers for macOS (`arm64` `.dmg`), Linux (`x64` and `arm64`
`.AppImage`) and Windows (`x64` NSIS `.exe` with our Linux `x64` WSL runtime),
auto-update metadata pointed at `astrateam-net/t3code`, and `SHA256SUMS`.

```sh
version=1.16.0
arch=x64
base="https://github.com/astrateam-net/t3code/releases/download/v$version"
for file in SHA256SUMS "t3-$version-linux-$arch.tar.gz"; do
  curl -fsSLO "$base/$file" || exit 1
done
grep " t3-$version-linux-$arch.tar.gz$" SHA256SUMS | shasum -a 256 -c -
```

## Build

Install Quilt, Rust and mise. Review `mise.toml`, then run these commands from
a clean clone.

```sh
git submodule update --init
mise trust
mise install
mise run check
scripts/frontend install
scripts/frontend test
scripts/frontend build
scripts/frontend pop
```

To build and smoke-test a standalone Linux server/CLI archive (`x64` or
`arm64`), install `patchelf` and `libatomic1` and run
`scripts/frontend archive [version]` (defaults to `1.16.0`) before popping the
patches. To build a desktop installer, run
`scripts/frontend desktop <mac|linux|win> <x64|arm64> [version]`.

Run **Actions → Draft release** with the pinned upstream tag (e.g. `v0.1.16`)
and optional `patch` number (`0`, `1`, …) to build all platforms, generate
`SHA256SUMS`, cut release notes from `CHANGELOG.md`, and create a draft GitHub
Release. Merging an `update/*` PR triggers the same draft release workflow.

## Deployment boundary

Each archive and desktop installer is self-contained and matches the upstream
runtime layout, so the Coder module installs the Linux archive directly from
`release_base_url` without fetching or overlaying an upstream tarball, and
desktop clients auto-update directly from `astrateam-net/t3code`. Verify
downloads against `SHA256SUMS`.

Serve the matching release through the owner-only T3 Coder tile. Retain the
tile's pairing flow and upstream API and WebSocket routes. A release upload
alone does not change any workspaces. Do not copy private GitHub credentials
into the client.

## Project information

- [Contribution guide](CONTRIBUTING.md) covers Quilt, tests and upstream upgrades.
- [Security policy](SECURITY.md) covers deployment and private reporting.
- [Upstream MIT license](https://github.com/pingdotgg/t3code/blob/v0.1.16/LICENSE)
  applies to T3 Code. Releases include its license and third-party notices.
