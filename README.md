# SupportFlow

An AI-assisted customer support desk built for the SMIT Hackathon "SupportFlow" task.

Customer submits a ticket → AI triages it (category, priority, summary) → Agent
reviews/edits the AI suggestion → Agent replies and resolves → status changes
and messages appear in real time via Socket.IO.

## Stack

- **Backend:** Node.js, Express, Socket.IO, SQLite (via `better-sqlite3` — no
  separate database server to install), JWT auth, bcrypt password hashing.
- **Frontend:** React + Vite, React Router, Axios, socket.io-client.
- **AI:** calls the Anthropic Claude API for triage if `ANTHROPIC_API_KEY` is
  set in the backend `.env`. If it's not set, or the API call fails/times
  out, the app automatically falls back to a built-in rule-based triage —
  so ticket creation never blocks on the AI service.

## Project layout

```
supportflow/
  backend/     Express API + Socket.IO server + SQLite database
  frontend/    React (Vite) app
```

## Setup

See the terminal commands provided separately for installing prerequisites
and running the project. In short:

1. `cd backend && npm install`, copy `.env.example` to `.env`.
2. `cd frontend && npm install`, copy `.env.example` to `.env`.
3. Run backend (`npm run dev` in `backend/`) and frontend (`npm run dev` in
   `frontend/`) in two terminals.
4. Open http://localhost:5173, register a **customer** account and an
   **agent** account (use two different emails / two browser windows),
   and try the flow.

## Demo flow (matches hackathon "Expected Demonstration")

1. Register/log in as a **customer**, submit a new ticket.
2. The AI automatically analyzes it and stores a suggested category,
   priority, and summary (shown in the amber "AI Triage Suggestion" box).
3. Log in as an **agent** (separate browser/incognito window), open the
   ticket, review/edit the AI's category & priority, and click "Save Review".
4. Agent clicks "Assign to me".
5. Customer and agent exchange messages on the ticket page — replies show
   up instantly on both sides without a refresh (Socket.IO).
6. Agent resolves the ticket with a required resolution note. Status
   change is reflected in real time on the customer's dashboard.
7. Dashboard stats (both customer and agent views) reflect the ticket
   counts by status.

## Business rules implemented

- Only authenticated users can hit ticket endpoints.
- Customers can only see their own tickets.
- Only the assigned agent can update/reply-to/resolve a ticket once it's
  assigned.
- A resolved ticket is locked from further edits/messages until an agent
  explicitly reopens it.
- Priority is restricted to Low/Medium/High at the database and API level.
- A ticket cannot be marked Resolved without a resolution note.
- The Anthropic API key lives only in `backend/.env` and is never sent to
  or used by the frontend.

## Notes

- The SQLite database file (`backend/supportflow.db`) is created
  automatically on first run — nothing to install or configure.
- To use real AI triage instead of the rule-based fallback, get an API key
  from https://console.anthropic.com and put it in `backend/.env` as
  `ANTHROPIC_API_KEY=...`.
