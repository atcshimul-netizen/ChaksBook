# ChaksBook

The independent online community platform for চা-খোর কল্যাণ সমিতি (চাকস).

## Current foundation

- React + TypeScript frontend
- Vite build tooling
- Node.js 22 + Express application server
- MySQL connection pool using `mysql2`
- Database-aware health endpoint at `/api/health`
- Responsive starter screen

## Local development

Requirements: Node.js 22.x and npm.

```bash
npm install
npm run dev
```

The Vite development server runs on port 5173.

## Production build

```bash
npm install
npm run build
npm start
```

The Express server serves the production build on the port provided by the hosting environment (defaults to 3000).

## Hostinger deployment

- Framework preset: Express
- Node.js version: 22.x
- Root directory: `./`
- Package manager: npm
- Entry file: `server.js`
- Build command: `npm run build` (after dependencies are installed)
- Start command: `npm start`
- Hostinger supplies the `PORT` environment variable automatically.

Configure these environment variables in hPanel. Do not upload a real `.env` file or commit credentials to GitHub:

- `NODE_ENV=production`
- `DB_HOST=127.0.0.1`
- `DB_PORT=3306`
- `DB_NAME=u200801427_chaksbook`
- `DB_USER=u200801427_chaksbook`
- `DB_PASSWORD` — the password generated in Hostinger

Set the database host to `127.0.0.1` for a Hostinger-hosted MySQL database. Do not enable external connections for this app's local database connection.

The `/api/health` endpoint checks whether the database settings exist and whether MySQL responds to a simple query. It returns HTTP 503 until the database credentials are configured and the database is reachable.

## Current scope

This is the initial application foundation, not a finished community platform. The current work establishes the deployment runtime and database connection layer. A session secret will be added to the hosting environment when session-based authentication is implemented. Authentication, database schema/migrations, media storage, moderation, posts, comments, reactions, notifications and dashboard features still need to be implemented and tested.
