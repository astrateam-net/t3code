# Contributing

Start from an up-to-date main branch. Create a topic branch and follow the
[build instructions](README.md#build). See the [security policy](SECURITY.md)
for sensitive reports. Use example paths and domains in tests and screenshots.

## Own new files in src

Add new files under `src/` at their final upstream-relative paths. Run
`scripts/frontend apply` after edits. The overlay checks for collisions and
refuses to overwrite local edits in the assembled checkout. Edit the original
source under `src/` and keep generated copies out of commits.

Run `mise run lint` for Flint, ShellCheck and Biome. Biome checks the entire
owned source tree including new files. Use `mise run lint:fix` for safe source
fixes. Run `mise run check` for the CI checks including overlay tests. The hk
hooks installed by mise also enforce commit hygiene and conventional messages.

## Edit the patch series

1. Run `export QUILTRC="$PWD/.quiltrc"` and `scripts/frontend apply`.
2. For a new change run `quilt new descriptive-name.diff`. Use
   `quilt add lib/t3code/...` before editing each affected file.
3. Include a regression test. Run `quilt refresh` and inspect `quilt diff`.
4. Run `scripts/frontend pop`, then `scripts/frontend test` and
   `scripts/frontend build` to test a clean reapplication.
5. Run `scripts/frontend pop` again. Check `git -C lib/t3code status --short`
   for leftover edits. Commit the patch and its entry in `patches/series`.

Keep one patch filename per line. CI checks the list against tracked diffs and
confirms the submodule is clean after applying and removing the series.

## Update upstream

Pop the series first. Fetch and check out the upstream release tag inside
`lib/t3code`, stage the gitlink and update `APP_VERSION` in `scripts/frontend`.
Check Node and pnpm against upstream's package.json and update both
`mise.toml` and the workflow if needed. Reinstall dependencies, review patch
conflicts and rerun the tests. Confirm the deployment uses the matching server.

## Submit a pull request

Target main. Keep the branch up to date, resolve review conversations and wait
for the required **verify** check. It builds the browser client and verifies the
archive. Maintainers should publish only artifacts built from reviewed code.
Dependabot groups monthly GitHub Actions updates. Upstream and its toolchain
are updated together manually.
