# ChaksBook

The independent online community platform for চা-খোর কল্যাণ সমিতি (চাকস).

## Current foundation

- React + TypeScript frontend
- Vite build tooling
- Node.js + Express application server
- Basic health endpoint at `/api/health`
- Responsive starter screen
- MySQL configuration template (database connection is not implemented yet)

## Local development

Requirements: Node.js 20 or newer and npm.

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

## Hostinger deployment notes

- Build command: `npm install && npm run build`
- Start command: `npm start`
- Entry file: `server.js`
- Configure environment variables in hPanel; do not upload a real `.env` file to GitHub.
- The MySQL database and credentials have not yet been created or configured.

## Important

This is the initial application foundation, not a finished community platform. Authentication, database schema, media storage, moderation, posts, comments, reactions, notifications and dashboard features will be implemented and tested in later stages.
