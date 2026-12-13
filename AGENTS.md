# Working on AstraTeam T3 Code

- Inspect the pinned upstream implementations first. Follow the Linear and Jira
  contracts for tracker behavior and keep provider logic inside its package.
- Put new files and tests in src at their upstream-relative paths. Use Quilt
  only for edits to existing upstream files. Never commit generated copies.
- Run mise run check for repository tooling and all owned source. Keep house
  formatting out of lib/t3code and preserve Quilt context whitespace.
- Run scripts/frontend test on the assembled tree. Check browser changes
  visually and exercise remote writes with mocked requests.
- Pop the series and verify a clean submodule before committing. Keep keys,
  private hostnames and real workspace data out of examples and fixtures.
