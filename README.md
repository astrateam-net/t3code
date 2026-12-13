# T3 Code for AstraTeam Coder

[![Frontend](https://github.com/astrateam-net/t3code-frontend/actions/workflows/frontend.yml/badge.svg?branch=main)](https://github.com/astrateam-net/t3code-frontend/actions/workflows/frontend.yml)
[![Release](https://img.shields.io/github/v/release/astrateam-net/t3code-frontend)](https://github.com/astrateam-net/t3code-frontend/releases/latest)

Open the active T3 Code project or file in a sibling Coder editor with one click
or your favorite editor shortcut. AstraTeam maintains this Quilt series over
[upstream T3 Code v0.1.16](https://github.com/pingdotgg/t3code/tree/v0.1.16).
Only the web client changes. The stock server, authentication and SSH integration stay upstream.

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

For T3 Code v0.1.16, download the [matching web bundle](https://github.com/astrateam-net/t3code-frontend/releases/tag/v0.1.16-at.1)
and verify it before extracting into an empty directory.

```sh
base=https://github.com/astrateam-net/t3code-frontend/releases/download/v0.1.16-at.1
file=t3code-web-0.1.16.tar.gz
curl -fsSLO "$base/$file"
echo "cf746f7ebe0fd500bc2f360d1d846e5534a43058ed07d58d474b05ae1b2a652f  $file" | shasum -a 256 -c -
```

The bundle contains static assets only. See [Deployment boundary](#deployment-boundary)
before switching your Coder tile.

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

The test and build steps apply the series. Tests check TypeScript, URL handling,
the React picker and shortcuts in Chromium. The build boots the production bundle
in Chromium before packaging. The archive contains static files at its root.
Keep the license and third-party notices together with the assets.

## Deployment boundary

Serve the matching release through the owner-only T3 Coder tile. Replace the
old compiled-JavaScript overlay when switching to this build. Retain the tile's
pairing flow and upstream API and WebSocket routes. A release upload alone
does not change any workspaces. Do not copy private GitHub credentials into the client.

## Project information

- [Contribution guide](CONTRIBUTING.md) covers Quilt, tests and upstream upgrades.
- [Security policy](SECURITY.md) covers deployment and private reporting.
- [Upstream MIT license](https://github.com/pingdotgg/t3code/blob/v0.1.16/LICENSE)
  applies to T3 Code. Releases include its license and third-party notices.
