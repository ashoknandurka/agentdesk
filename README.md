# AgentDesk

A customer-support AI agent for a mock e-commerce store, built with LangGraph.js, LangChain.js,
Express, React and MongoDB. Work in progress: built phase by phase.

## Requirements

- Node.js LTS (see `.nvmrc`): `nvm install && nvm use`
- Docker (for the local MongoDB Atlas image with Vector Search)

## Run locally

```bash
npm install                      # installs root, server and client (npm workspaces)
cp server/.env.example server/.env
npm run db:up                    # start MongoDB (Atlas Local) on port 27018
npm run dev                      # API on :4000, React on :5173
```

Open http://localhost:5173: both "API" and "Database" should show **connected**.

## Demo data and accounts

```bash
npm run seed:demo -w server      # demo accounts + orders (re-run any time to reset them)
npm run seed:docs -w server      # store policy documents for the knowledge base
```

`seed:demo` needs `SEED_DEMO_PASSWORD` in `server/.env`: every demo account uses that password.
It refuses to run in production.

| Account                    | Role     | Use it to try                                                    |
| -------------------------- | -------- | ---------------------------------------------------------------- |
| `priya.sharma@example.com` | customer | 7 orders (ORD1001–ORD1007): track, cancel, return, escalate      |
| `rahul.verma@example.com`  | customer | 1 order (ORD2001). Ask about ORD1001: it's Priya's, so not found |
| `agent@agentdesk.example`  | agent    | Support dashboard (`/support`): reply, hand back to the AI       |
| `admin@agentdesk.example`  | admin    | Support dashboard + knowledge base uploads                       |

**One-click login:** in development the login page shows a "Demo accounts" box. To make a
click log you in directly, put the same password in `client/.env.development.local`
(see `client/.env.example`):

```bash
VITE_DEMO_PASSWORD=<same value as SEED_DEMO_PASSWORD>
```

That file is used by `npm run dev` only, so the password never ends up in a production build.
New sign-ups are always customers with no orders. The store has no checkout: orders come
from the seed script, standing in for the shop's real order system.

## Scripts

| Command                                 | What it does                    |
| --------------------------------------- | ------------------------------- |
| `npm run dev`                           | Server (watch mode) + client    |
| `npm run build`                         | Compile server, build client    |
| `npm run typecheck`                     | TypeScript checks for both apps |
| `npm run lint` / `lint:fix`             | ESLint                          |
| `npm run format` / `format:check`       | Prettier                        |
| `npm run db:up` / `db:down` / `db:logs` | Manage the MongoDB container    |

## Tests

```bash
npm test                                # all tests (unit + integration), ~20 s
npm run test:unit -w server             # pure functions only, no database, ~2 s
npm run test:integration -w server      # API + database + agent graph
npm run test:coverage -w server         # with a coverage report in server/coverage/
```

The tests need the MongoDB container (`npm run db:up`), but **no API keys and no
internet**: the LLM and the embeddings are replaced by fakes (`server/test/helpers/`), so
the results are the same on every run. They use their own database, `agentdesk_test`,
which is wiped at the start of each run; your development data is never touched.

## AI evaluation

The tests check that the code is correct. The evaluation measures how good the **real AI**
is: it runs a fixed set of questions with known answers through Gemini and Voyage and
writes the scores to `server/evals/report.md`.

```bash
npm run eval:setup -w server            # once: demo data + policies in the agentdesk_eval database
npm run eval -w server                  # all suites, ~10 min, ~90 LLM calls
npm run eval -w server -- retrieval     # one suite: intents | retrieval | answers
npm run eval -w server -- --no-judge    # skip the LLM judge (fewer calls)
```

| Suite       | Measures                                                                                                        |
| ----------- | --------------------------------------------------------------------------------------------------------------- |
| `intents`   | Classification accuracy, including Hinglish and prompt injection                                                |
| `retrieval` | Hit@1, Hit@k, MRR, false positives, both for the raw question and for the classifier’s rewritten query          |
| `answers`   | End-to-end: facts, tools used, forbidden claims (leaks, false success), groundedness (LLM judge), latency, cost |

The questions and their expected answers are in `server/src/evals/dataset.ts`. Run the
evaluation after changing a prompt, the model, the chunking or `RAG_MIN_SCORE`, and compare
the report with the previous one. Scores vary a little between runs because LLM output
does. The free tier limits requests per minute; raise `EVAL_DELAY_MS` (default 2500) if
you hit rate-limit errors.
