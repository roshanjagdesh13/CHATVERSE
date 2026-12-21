# Contributing

Use Node 24 and a clean checkout. Run `npm run bootstrap -- --prepare-only` and follow [the test guide](README.md#verification). Keep changes scoped and include regression tests and documentation. Add a new ordered Prisma migration for persistence changes. Never edit applied migrations or commit test databases.

Use browser profiles with disposable accounts. Avoid production keys in your shell and check staged changes with `git diff --cached` and `gitleaks git --staged --redact`. When changing privacy boundaries, document what the browser and server can read, failure behavior and compatibility with older records.

Summarize the problem, changes, verification results and remaining risks in a pull request. Screenshots must show fictional data. Report sensitive issues through [private channels](SECURITY.md).
