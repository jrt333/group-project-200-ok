# Backend tests

All test layers use **node:test** (Node's built-in test runner). No
external test framework is needed — everything runs on Node alone.

| Layer | Pattern | What it proves |
|---|---|---|
| Unit | `test/unit/*.test.mjs` | Controller functions called directly, with model methods replaced via monkey-patching. Pure logic + DB-mocked code paths. |
| API | `test/api/*.test.mjs` | Real Express app + real HTTP via `apiTestUtils.js`, but DB calls are mocked. Exercises route + middleware + controller. |
| Harness | `test/harness/*.test.mjs` | Spawns the Python sub-pipeline (`runItineraryAI`). |
| Integration | `test/postman/*.postman_collection.json` | Newman / Postman against a running server (real HTTP, real DB). |

Drop a new file into the matching folder and the runner picks it up
automatically — no `package.json` change needed.

## 1. Run unit tests

No DB or network required.

```bash
yarn test:unit
```

## 2. Run API tests

Same as unit (DB is still mocked); the difference is they exercise the
route + middleware via real HTTP on `127.0.0.1`.

```bash
yarn test:api
```

## 3. Run the Python harness

```bash
yarn test:harness
```

Requires the Python venv. If first run fails, set it up once with
`yarn setup-itinerary-ai`.

## 4. Run everything (1 + 2 + 3)

```bash
yarn test
```

## 5. Run Newman integration tests

These require the backend to be running locally and a working test
account in `test/postman/local.postman_environment.json` (see seed
defaults `alice@example.com` / `Password123` if you've run `yarn seed`).

```bash
# Terminal A
yarn dev

# Terminal B
yarn test:integration
```

## Adding tests for a new controller

- **Unit** → `test/unit/<yourController>.test.mjs`. Follow
  `test/unit/activityController.test.mjs` or
  `test/unit/planAIController.test.mjs` for the monkey-patch pattern
  (replace `Model.find = ...` etc., restore in `afterEach`).
- **API** → `test/api/<feature>.api.test.mjs`. Use `createJsonApp` and
  `requestJson` from `test/api/apiTestUtils.js`.
- **Harness** → `test/harness/<name>.test.mjs`.
- **Integration** → add requests to the existing
  `Itinerary-API.postman_collection.json`, or drop a new
  `<feature>.postman_collection.json` into `test/postman/`.

## Cross-platform note

All four scripts run via small Node helpers in `scripts/run-tests.mjs`
and `scripts/run-newman.mjs`, so they work identically on macOS, Linux,
and Windows (cmd / PowerShell / Git Bash).
