# T3 Code for AstraTeam Coder

This repository tracks a Quilt series over the official T3 Code v0.1.16 submodule.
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

## Maintain the series

Run `export QUILTRC="$PWD/.quiltrc"` and `scripts/frontend apply`.
Use `quilt new` for a new patch and `quilt add lib/t3code/...` before editing.
Run `quilt refresh`, pop the series, then retest from a clean checkout.
Commit the refreshed patches and series with the submodule popped.

For a new upstream release, pop first, fetch the upstream tag, check it out
inside lib/t3code, stage the gitlink, and update APP_VERSION in scripts/frontend.
Reinstall, reapply and review conflicts. Verify the server version before rollout.
