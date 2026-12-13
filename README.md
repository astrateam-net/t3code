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

The [AstraTeam release](https://github.com/astrateam-net/t3code/releases/tag/v0.1.16-at.7)
targets T3 Code v0.1.16. Download into an empty directory and verify both archives.

```sh
base=https://github.com/astrateam-net/t3code/releases/download/v0.1.16-at.7
for file in SHA256SUMS t3code-web-0.1.16.tar.gz astra-plane-0.1.16-linux-x64.tar.gz; do
  curl -fsSLO "$base/$file" || exit 1
done
shasum -a 256 -c SHA256SUMS
```

The web bundle uses the installed server's production icons. The optional
Linux x64 executable needs the matching upstream runtime and libraries.
See [Deployment boundary](#deployment-boundary) before switching your Coder tile.

## Build

Install Quilt and mise. Review mise.toml, then run these commands from a clean clone.

```sh
git submodule update --init
mise trust
mise install
mise run check
scripts/frontend install
scripts/frontend test
scripts/frontend build
scripts/frontend pop
(cd dist && shasum -a 256 -c SHA256SUMS)
```

To build the optional server on Linux x64, install `patchelf` and run
`scripts/frontend server` immediately after `scripts/frontend build` and before
popping the patches. This produces a server overlay and updates SHA256SUMS.
The smoke test checks Plane registration against an isolated server.

The test and build steps apply the series. Tests check TypeScript, URL handling,
the React picker and shortcuts in Chromium. The build boots the production bundle
in Chromium before packaging. The web archive contains static files at its root.
Keep the license and third-party notices together with the assets.

## Deployment boundary

The Linux x64 overlay supplies only the executable and notices. Use the
matching upstream runtime for all other files, including its production icons.
Verify both archives against pinned hashes. Keep a stock executable for rollback.

Serve the matching release through the owner-only T3 Coder tile. Replace the
old compiled-JavaScript overlay when switching to this build. Retain the tile's
pairing flow and upstream API and WebSocket routes. A release upload alone
does not change any workspaces. Do not copy private GitHub credentials into the client.

## Project information

- [Contribution guide](CONTRIBUTING.md) covers Quilt, tests and upstream upgrades.
- [Security policy](SECURITY.md) covers deployment and private reporting.
- [Upstream MIT license](https://github.com/pingdotgg/t3code/blob/v0.1.16/LICENSE)
  applies to T3 Code. Releases include its license and third-party notices.
