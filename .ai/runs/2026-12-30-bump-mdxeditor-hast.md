# Run: refresh the markdown editor and HTML parser packages

- **Date:** 2026-12-30
- **Branch:** `chore/bump-mdxeditor`. No spec: a dependency update (`direct`).
- **Agent and model:** Claude Code, Claude Opus 5.6 (weekly security routine).

## What was done

1. `yarn up -R @mdxeditor/editor hast-util-raw hast-util-from-html --mode=update-lockfile`: `@mdxeditor/editor`
   4.3.3 → 4.6.8 (range `^4.0.4` of `@open-mercato/ui`), `hast-util-raw` 9.1.0 → 9.2.2, `hast-util-from-html`
   2.0.3 → 2.1.0; both now use `parse5` 8.1.1.
2. `parse5` 7.3.0 stays only for `jsdom` 26 and its types (unit tests); it leaves with a `jsdom` major.
3. No manifest or `resolutions` change; the 5-day `npmMinimalAgeGate` was not bypassed.

## Validation

- `yarn install --immutable --mode=skip-build` passes.
- Every name that `@open-mercato/ui` 0.11.0 imports from the editor is exported by 4.6.8.
- `rehype-parse` and `rehype-raw` parse a small HTML sample with the refreshed packages.
- `yarn npm audit --all --recursive`: no entry for `@mdxeditor/editor` is left.
- `node scripts/guard.mjs`: no blocking findings.
- `yarn verify` was not run locally; CI runs it on the pull request.
