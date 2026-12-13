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

In the project picker, choose any combination of projects and modules in
that Plane workspace. For example, a single local folder can list all issues
from **Product** and just **Operations / Procurement** and **Sales / Renewals**.
A Git remote is optional. No GitHub or GitLab copies are created. Plane issues
appear alongside existing repository issues. The same issue appears once when
selections overlap. Whole projects include all their modules.

This release reads work items, states, labels, assignees and comments. Open
the original item in Plane to change it. Filters operate on loaded pages.
Mention filtering is unavailable. The project binding is per T3 project and
uses a single standalone tracker account. Check existing Jira or Linear
bindings before switching. Module selection filters the visible issue list.
Plane account permissions govern access to the underlying data.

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

The [AstraTeam release](https://github.com/astrateam-net/t3code/releases/tag/v0.1.16-at.3)
targets T3 Code v0.1.16. Download into an empty directory and verify both archives.

```sh
base=https://github.com/astrateam-net/t3code/releases/download/v0.1.16-at.3
for file in SHA256SUMS t3code-web-0.1.16.tar.gz astra-plane-0.1.16-linux-x64.tar.gz; do
  curl -fsSLO "$base/$file" || exit 1
done
shasum -a 256 -c SHA256SUMS
```

The web bundle uses the installed server's production icons. The optional
Linux x64 executable needs the matching upstream runtime and libraries.
See [Deployment boundary](#deployment-boundary) before switching your Coder tile.

## Build

Install Quilt, Node and pnpm (versions in .mise.toml). From a clean clone run

```sh
git submodule update --init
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
