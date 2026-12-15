# Tested toolchain

Verified on Windows with Node **24.24.0**, npm **11.21.3**, and MongoDB **8.0**. `.nvmrc` identifies the runtime patch; `package-lock.json` is the single resolution source and `npm ci` is the reproducible install path. The original host Node 24.15.0 was left intact; the verification runtime was downloaded into ignored `.local/`.

| Component                          | Tested resolution                                      |
| ---------------------------------- | ------------------------------------------------------ |
| React / React DOM                  | 19.3.1                                                 |
| Vite / React plugin                | 8.4.2 / 6.3.1                                          |
| React Flow                         | @xyflow/react 13.1.0                                   |
| React Router DOM                   | 7.18.7                                                 |
| TanStack Query / Zustand           | 5.108.7 / 5.1.0                                        |
| Zod                                | 4.6.7                                                  |
| Dagre (generated graph layout)     | @dagrejs/dagre 3.1.5                                   |
| Express / Mongoose                 | 5.3.0 / 9.13.4                                         |
| express-session / connect-mongo    | 1.19.0 / 6.0.0                                         |
| Argon2                             | 0.44.0 (Argon2id, 64 MiB, 3 iterations, parallelism 1) |
| Helmet / express-rate-limit / Pino | 8.3.1 / 8.7.6 / 10.4.0                                 |
| Vitest / Playwright                | 4.1.12 / 1.66.0                                        |
| ESLint / Prettier                  | 10.17.0 / 3.10.2                                       |

Official references consulted for the installed APIs: [Node releases](https://nodejs.org/en/about/previous-releases), [Vite](https://vite.dev/guide/), [React Flow 13 migration](https://reactflow.dev/learn/troubleshooting/migrate-to-v13), [Router 7](https://reactrouter.com/7.18.7/start/declarative/installation), [Query](https://tanstack.com/query/latest/docs/framework/react/overview), [Zod 4](https://zod.dev/api), [Express 5 routing](https://expressjs.com/en/guide/migrating-5/), [sessions](https://expressjs.com/en/resources/middleware/session/), [connect-mongo](https://github.com/jdesboeufs/connect-mongo), [Argon2](https://github.com/ranisalt/node-argon2), [Mongoose](https://mongoosejs.com/docs/guide.html), [atomic updates](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/), and [rate limits](https://express-rate-limit.mintlify.app/reference/configuration).

React Flow uses its required stylesheet and an explicitly sized parent; its attribution is retained. Its v13 changesets are iterable objects, not arrays. Express 5's named `/{*path}` SPA fallback is after the JSON API 404. Mongoose uses `returnDocument: 'after'` and explicit index creation; embedded schemas disable minimization to retain canonical empty configs. npm's Argon2 install script is explicitly approved in package.json for reproducibility.

## Domain workload measurement

100 measured runs after 10 warmups, on this Windows environment under concurrent browser/tool activity: a strict-valid fixture with **100 nodes**, **300 edges**, **201 evaluated predicates**, and **100 recorded entries** completed at **9.38 ms median**, **46.86 ms p95**, **58.06 ms maximum**. These are local measurements, not deployment latency guarantees. The fixture is tracked in `packages/domain/fixtures/large.js`. A dense looping variant verifies that complete serialized results remain within 4 MiB and metrics match committed events.
