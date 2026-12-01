Minimal type stand-ins used **only** where `@types/react` and `@types/ws` cannot be installed
(`tsc -p tsconfig.offline.json`). They are loose: JSX props and React APIs are barely checked.
On a machine with registry access run `npm install` then `npm run typecheck` for the strict check,
and delete this folder once that passes.
