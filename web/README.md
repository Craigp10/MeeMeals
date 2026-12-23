# web

Vite + React + TypeScript app carried over from the retired v1 `client/` (see ADR 002).

```
cp .env.example .env   # set API_PROXY_TARGET to the Go service
npm install
npm run dev            # dev server; /api is proxied to API_PROXY_TARGET
npm run build | lint | typecheck | test
```

- All HTTP goes through `src/api/client.ts` (same-origin `/api`). No API host is hardcoded.
- `src/api/index.ts` returns stubbed data until the Go API has endpoints (#29-#32) and screens are wired (#40-#42).
- Meal slots come from `useSlots()` (`src/slots.ts`); never hardcode slot names.
- Auth is a no-op for now (#51): there is one fixed dev user and no sign-in screens.
