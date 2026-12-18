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
