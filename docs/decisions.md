# Decisions

- 2026-12-13: Preserve the supplied plan. Use JavaScript/JSX and source ESM exports from the domain workspace.
- Use explicit dependency majors with one tested root lockfile. Run real installed MongoDB for integration checks; Docker deployment remains separately verifiable when a Docker runtime is available.
- No optional roadmap features are included.
- Use React Flow 13 iterable changesets with Vite 8 / React plugin 6 after verifying their official current APIs. Keep React Router on its patched 7.18.7 declarative/data-router API. Exact tested resolutions are in toolchain.md and package-lock.json.
- Reserve bounded metadata space in incremental trace accounting so the entire serialized engine result, including validation and metrics, remains below the trace cap. Controlled tests verify dense loop behavior.
- Scope deployment preparation to the single-origin topology in the plan. No public deployment target was requested. Docker execution is unavailable on this host; files and non-container production serving are verified separately.
