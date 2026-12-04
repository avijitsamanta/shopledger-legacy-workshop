# ShopLedger

## Stack

- Node.js with CommonJS modules
- Express 4
- JSON file persistence in `data/db.json`
- Plain HTML, CSS, and browser JavaScript
- No build step

## Module map

- `server.js`: Express app setup, static files, route mounting, and invoice route
- `routes/`: HTTP API handlers
- `lib/`: pricing, tax, coupons, inventory, orders, ledger, reports, dates, invoice, and persistence logic
- `public/`: browser POS UI
- `data/db.json`: application data

## Commands

- Install: `npm install`
- Start: `npm start`
- Test: `npm test` (currently a placeholder and does not run tests)

## Rules

- Write characterization tests before changing behavior.
- Change only the module the ticket is about.
- Tests never touch `data/db.json`.
- Add no dependencies.
