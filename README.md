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

## Scripts

| Command                                 | What it does                    |
| --------------------------------------- | ------------------------------- |
| `npm run dev`                           | Server (watch mode) + client    |
| `npm run build`                         | Compile server, build client    |
| `npm run typecheck`                     | TypeScript checks for both apps |
| `npm run lint` / `lint:fix`             | ESLint                          |
| `npm run format` / `format:check`       | Prettier                        |
| `npm run db:up` / `db:down` / `db:logs` | Manage the MongoDB container    |
