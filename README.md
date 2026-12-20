# MarketTwin

**MarketTwin** is a multi-service crowd-safety and market-simulation platform for winter markets, festivals, and large public events. It combines a C++17 crowd engine, a Flask authentication and simulation API, a Rust multiplayer session server with a chat feature, and a SvelteKit + Three.js frontend.

The project supports three connected experiences:

- **Edit Layout** — design a venue in 3D with buildings, paths, open areas, and movement restrictions.
- **Simulate** — stream the layout to the C++ engine and watch live crowd movement and queue behaviour.
- **Game / Play Together** — build and run a winter park with coins, visitors, rides, staff, saved parks, shared parks, roles, and chat.

## Table of Contents

- [What MarketTwin Does](#what-markettwin-does)
- [Architecture at a Glance](#architecture-at-a-glance)
- [Repository Layout](#repository-layout)
- [Service Map and Ports](#service-map-and-ports)
- [Prerequisites](#prerequisites)
- [Configuration](#configuration)
- [Build and Run](#build-and-run)
- [Frontend Modes](#frontend-modes)
- [Simulation Engine](#simulation-engine)
- [Backend APIs](#backend-apis)
- [WebSocket Protocols](#websocket-protocols)
- [Multiplayer and Chat](#multiplayer-and-chat)
- [Game Mode](#game-mode)
- [Performance Notes](#performance-notes)
- [Troubleshooting](#troubleshooting)
- [Development Notes](#development-notes)

## What MarketTwin Does

- **3D venue editing** — place stages, stalls, heater tents, paths, open areas, and movement zones in a live Three.js scene.
- **Live crowd simulation** — serialise a venue layout, load it into the C++ engine over WebSocket, and render live agent positions, queue counts, and served counts.
- **Crowd navigation** — A* routing over a road graph, building footprints as obstacles, visitor and staff walkways, rerouting after edits, local avoidance, and gate-based exits.
- **Game mode** — a 52 m × 52 m winter park with a 4 m tile grid, 1,000 starting coins, rides, stalls, tents, landscaping, visitor queues, ride upkeep, mechanics, and localStorage saves.
- **Multiplayer parks** — Flask login, Rust-hosted sessions, Owner / Editor / Viewer roles, shared park state, live room events, and a separate chat channel.
- **Operational visibility** — the frontend shows whether the direct C++ WebSocket backend is connected and which execution environment label is configured.

## Architecture at a Glance

```text
┌─────────────────────────────────────────────────────────────────────┐
│                         Browser: SvelteKit + Three.js               │
│                                                                     │
│  Edit Layout / Simulate ───────────────► direct WebSocket           │
│  Game (single player) ─────────────────► direct WebSocket           │
│  Game (multiplayer) ───────────────────► Rust room WebSocket        │
│  Login / sign-up ──────────────────────► Flask HTTP API             │
└───────────────┬───────────────────────────────┬─────────────────────┘
                │                               │
                │ ws://localhost:6050           │ http://localhost:6051
                ▼                               ▼
┌──────────────────────────────┐   ┌──────────────────────────────────┐
│ C++17 crowd engine           │   │ Flask auth + simulation API      │
│ Boost.Asio / Beast / JSON    │   │ Flask-JWT-Extended, MongoEngine  │
│                              │   │                                  │
│ One world per WebSocket      │   │ MongoDB "Liquidity" database     │
│ connection                   │   │                                  │
└──────────────────────────────┘   └──────────────────────────────────┘
                ▲
                │ spawned per multiplayer session
                │ random 127.0.0.1 port
┌───────────────┴─────────────────────────────────────────────────────┐
│ Rust multiplayer server — http://localhost:7080                     │
│ Axum + Tokio                                                        │
│                                                                     │
│ JWT verification · sessions · members · roles · room broadcast      │
│ chat service · per-session C++ engine lifecycle · WebSocket proxy   │
└─────────────────────────────────────────────────────────────────────┘
```

### Request flows

**Single-player simulation**

1. The frontend serialises the active layout into a `SimulationPayload`.
2. `frontend/src/lib/api/simAdapter.ts` connects to `VITE_WS_URL` (default `ws://localhost:6050`).
3. The adapter clears the engine, sends venue bounds, obstacles, buildings, paths, and open areas, seeds visitors, assigns shops, and starts the simulation.
4. The C++ engine sends `state.snapshot` / `state.updated` messages and a `simulation.tick` message on every tick.

**Authentication**

1. The frontend calls Flask at `VITE_AUTH_URL` (default `http://localhost:6051`).
2. Flask validates the user against MongoDB and returns a JWT access token.
3. The same `JWT_SECRET_KEY` must be configured for Flask and the Rust server.

**Multiplayer**

1. The player logs in through Flask and receives a JWT.
2. The player creates or joins a session on the Rust server.
3. When the owner starts the session, Rust spawns a dedicated C++ engine process on a random localhost port and connects to it over WebSocket.
4. Rust proxies engine messages into the room broadcast channel.
5. The owner's browser runs the game simulation and sends `game.park` snapshots; guests send `game.action` messages that the owner applies.
6. Chat runs over a separate WebSocket at `/sessions/{id}/chat`.

## Repository Layout

```text
Liquidity/
├── core/                         # C++17 crowd engine and WebSocket server
│   ├── CMakeLists.txt
│   └── src/
│       ├── main.cpp              # CLI/env configuration and server startup
│       ├── AI/
│       │   ├── CrowdManager.*    # movement, avoidance, shop assignment, exits
│       │   └── ShopManager.*     # buildings and shop lookup
│       ├── math/                 # Vector2 and transform helpers
│       ├── navigation/           # A*, road graph, blocks, restricted zones
│       ├── objects/              # People, Building, Object, sizes/types
│       └── networking/
│           ├── WebSocketServer.* # Boost.Asio/Beast server, tick loop, sessions
│           ├── SimulationController.* # commands, snapshots, tick payloads
│           └── Json.*            # fast JSON writing helpers
├── backend/                      # Flask authentication and simulation API
│   ├── __main__.py               # Flask app factory/startup, CORS, port 6051
│   └── src/
│       ├── auth/auth.py          # /api/auth/create and /api/auth/login
│       ├── db/db.py              # MongoEngine/PyMongo connection
│       ├── models/user.py        # User document
│       ├── routes/simulation.py  # REST simulation and telemetry endpoints
│       └── routes/test.py        # /api/test/
├── server/                       # Rust multiplayer server
│   ├── Cargo.toml
│   └── src/
│       ├── main.rs               # Tokio/Axum startup, default port 7080
│       ├── auth/                 # JWT verification and middleware
│       ├── engine.rs             # spawns and proxies one C++ engine per session
│       ├── handlers/             # HTTP session handlers, room WS, chat WS
│       ├── models/               # Session, member/role, chat message
│       ├── routes/               # /sessions routes
│       ├── services/             # session, member, permission, chat services
│       └── state.rs              # in-memory sessions, rooms, engines, online users
├── frontend/                     # SvelteKit + Three.js application
│   ├── .env.example
│   ├── package.json
│   └── src/
│       ├── routes/+page.svelte   # Edit / Simulate / Game mode switching
│       └── lib/
│           ├── api/
│           │   ├── simAdapter.ts          # C++ engine and room WebSocket adapter
│           │   └── multiplayer.svelte.ts  # Flask auth, Rust sessions, chat
│           ├── components/
│           │   ├── FairCanvas3D.svelte    # 3D venue editor/viewer
│           │   ├── SimulatePanel.svelte   # simulation controls and status
│           │   ├── EditSidebar.svelte     # layout editing tools
│           │   └── game/                  # game canvas, menu, card, chat, MP UI
│           ├── data/                      # presets, game catalog, asset mapping
│           ├── sim/                       # local simulation helpers
│           ├── stores/
│           │   ├── fairStore.svelte.ts    # layouts, mode, simulation state
│           │   └── gameStore.svelte.ts    # park, coins, visitors, shared parks
│           ├── types/                     # TypeScript contracts
│           └── utils/                     # units, zones, geometry helpers
├── requirements.txt              # Python dependencies
├── .env.example                  # minimal C++ environment example
└── README.md
```

### How the crowd is managed
both CrowdManager and ShopManager are singletons
<img width="2142" height="975" alt="image" src="https://github.com/user-attachments/assets/31ffce8b-5b49-42c8-aa0f-1bd40a785aaa" />

The singleton accessors are a convenience for code that needs the active crowd or shop manager. In the current engine, each WebSocket connection owns its own `SimulationController`, and that controller calls `activate()` before handling messages or ticking. `activate()` points the singleton accessors at that controller's `CrowdManager` and `ShopManager`, so one process can serve multiple isolated worlds without mixing their people or buildings.

## Service Map and Ports

| Service | Default URL | Purpose | Configured by |
|---|---|---|---|
| C++ crowd engine | `ws://localhost:6050` | Direct single-player simulation and game-mode engine | `MARKETTWIN_WS_HOST`, `MARKETTWIN_WS_PORT`, `WS_TICK_MS`, `--tick-ms` |
| Flask API | `http://localhost:6051` | Auth, MongoDB-backed users, REST simulation/telemetry | `PORT`, `DB_URI`, `JWT_SECRET_KEY`, `CORS_ORIGINS` |
| Rust multiplayer server | `http://localhost:7080` | Sessions, members, room WebSocket, chat, engine spawning | `PORT`, `JWT_SECRET_KEY`, `ENGINE_BIN` |
| Frontend dev server | `http://localhost:5173` | SvelteKit application | Vite defaults; `frontend/.env` |
| Per-session C++ engine | random `127.0.0.1:<port>` | Isolated world for one multiplayer session | Spawned by Rust; not configured manually |

> **Port 7070 warning:** AnyDesk commonly listens on `7070`. The Rust server defaults to `7080` for that reason. Do not stop AnyDesk if you rely on remote access; move the Rust server instead.

## Prerequisites

- **C++17 compiler** and **CMake 3.16+**
- **Boost 1.75+** with Asio, Beast, and JSON components
- **Python 3.11+** and `venv`
- **Rust** with edition 2024 support (current stable toolchain)
- **Node.js 20+** and **npm**
- **MongoDB** (Atlas or local) for Flask authentication
- A modern browser with WebGL and WebSocket support

Typical package names:

```bash
# Fedora
sudo dnf install gcc-c++ cmake boost-devel

# Debian / Ubuntu
sudo apt install build-essential cmake libboost-all-dev
```

## Configuration

MarketTwin uses two different environment files:

- **Root `.env`** — backend secrets and service settings. Flask loads it with `python-dotenv`; Rust loads it with `dotenvy`. The C++ engine does **not** load `.env`; it reads process environment variables directly.
- **`frontend/.env`** — Vite variables. Vite reads this file because the frontend project root is `frontend/`. A `VITE_*` line in the repository-root `.env` is ignored by Vite.

### Root `.env`

Create or update the root `.env`:

```env
# Required by Flask auth and the Rust server.
# Use a long random value and keep it identical in both services.
JWT_SECRET_KEY=replace-with-a-long-random-secret

# Required by Flask auth. The database name is fixed to "Liquidity".
DB_URI=mongodb://127.0.0.1:27017

# Optional: Rust engine binary path.
# Default: ../core/build/WinterHacks when Rust is started from server/.
# ENGINE_BIN=../core/build/WinterHacks

# Optional: Flask CORS allow-list.
# CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173

# Optional: Flask/Rust port override.
# Do not set a single shared PORT unless you run the services separately
# with different values. Flask defaults to 6051; Rust defaults to 7080.
# PORT=6051
```

Notes:

- `DB_USERNAME` and `DB_PASSWORD` are not read by the current code. Only `DB_URI` is used.
- The Flask auth blueprint is registered only when **both** `DB_URI` and `JWT_SECRET_KEY` are present.
- The Rust server requires `JWT_SECRET_KEY`; without it, JWT verification fails and protected requests return `401`.
- Keep `.env` out of version control. It is already covered by `.gitignore`.
- If your root `.env` still contains `VITE_API_BASE_URL=ws://localhost:6050` or `MARKETTWIN_WS_HOST=ws://localhost:7070`, remove those lines. They do not configure the current frontend, and `MARKETTWIN_WS_HOST` must be a bind address, not a URL.

### `frontend/.env`

Create `frontend/.env`:

```env
# Direct C++ WebSocket engine used by Simulate and single-player Game mode.
VITE_WS_URL=ws://localhost:6050

# Label shown in the UI: "local" or "aws".
VITE_EXECUTION_ENV=local

# Flask authentication API.
VITE_AUTH_URL=http://localhost:6051

# Rust multiplayer server base URL. The frontend converts this to ws://.
VITE_ROOM_URL=http://localhost:7080
```

Important details:

- `VITE_AUTH_URL` and `VITE_ROOM_URL` must be **HTTP(S)** URLs. The multiplayer code derives the room WebSocket URL automatically.
- `VITE_WS_URL` is a **WebSocket** URL and is used for the direct C++ engine.
- `VITE_EXECUTION_ENV` only changes the displayed environment label; it does not select a backend.
- `VITE_*` values are embedded in the browser bundle. Never put secrets in `frontend/.env`.

### Environment variable reference

| Variable | Read by | Default | Meaning |
|---|---|---|---|
| `MARKETTWIN_WS_HOST` | C++ | `0.0.0.0` | Bind address, e.g. `127.0.0.1`. Not a URL. |
| `MARKETTWIN_WS_PORT` | C++ | `6050` | WebSocket listen port. |
| `WS_TICK_MS` | C++ | `33` | Tick interval in milliseconds. |
| `--tick-ms` | C++ CLI | `33` | Command-line override for the tick interval. |
| `PORT` | Flask, Rust | `6051` / `7080` | HTTP listen port. Avoid setting one shared value. |
| `DB_URI` | Flask | none | MongoDB connection string. Required for auth. |
| `JWT_SECRET_KEY` | Flask, Rust | none | Shared HS256 signing secret. Required for auth/multiplayer. |
| `CORS_ORIGINS` | Flask | localhost + preview origins | Comma-separated Flask CORS allow-list. |
| `ENGINE_BIN` | Rust | `../core/build/WinterHacks` | C++ binary spawned per multiplayer session. |
| `VITE_WS_URL` | Frontend | `ws://localhost:6050` | Direct C++ engine WebSocket. |
| `VITE_EXECUTION_ENV` | Frontend | `local` | Display label: `local` or `aws`. |
| `VITE_AUTH_URL` | Frontend | `http://localhost:6051` | Flask auth API base. |
| `VITE_ROOM_URL` | Frontend | `http://localhost:7080` | Rust multiplayer base. |

## Build and Run

### 1. Build the C++ engine

From the repository root:

```bash
cmake -S core -B core/build
cmake --build core/build --config Release
```

The binary is normally:

- Linux/macOS: `core/build/WinterHacks`
- Windows multi-config generators: `core/build/Release/WinterHacks.exe`

Run it:

```bash
./core/build/WinterHacks
```

Default behaviour:

- Listens on `0.0.0.0:6050`
- Ticks every `33` ms
- Creates an isolated simulation world per WebSocket connection

Override configuration:

```bash
MARKETTWIN_WS_HOST=127.0.0.1 \
MARKETTWIN_WS_PORT=6050 \
WS_TICK_MS=33 \
./core/build/WinterHacks
```

Or:

```bash
./core/build/WinterHacks --tick-ms 33
```

The C++ engine does not read `.env`. Export variables in the shell or pass them to the process.

### 2. Start the Flask API

From the repository root:

```bash
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python -m backend
```

Default URL: `http://localhost:6051`

Useful checks:

```bash
curl http://localhost:6051/api/test/
curl http://localhost:6051/api/simulation/health
```

If `DB_URI` or `JWT_SECRET_KEY` is missing, the app still starts, but the `/api/auth/*` routes are not registered. To force a different Flask port for this process only:

```bash
PORT=6051 python -m backend
```

Do not put a shared `PORT` in the root `.env` unless you also give Flask and Rust separate values.

### 3. Start the Rust multiplayer server

From the `server/` directory:

```bash
cd server
cargo run
```

Default URL: `http://localhost:7080`

The default `ENGINE_BIN` is `../core/build/WinterHacks`, which resolves correctly when Rust is started from `server/`. If you start Rust from the repository root instead, set an explicit path:

```bash
cd server
ENGINE_BIN=../core/build/WinterHacks PORT=7080 cargo run
```

or from the root:

```bash
ENGINE_BIN=core/build/WinterHacks PORT=7080 cargo run --manifest-path server/Cargo.toml
```

Rust behaviour:

- Loads `.env` from `server/` or a parent directory via `dotenvy`.
- Verifies Flask-issued JWTs with `JWT_SECRET_KEY`.
- Creates in-memory sessions and rooms.
- Spawns one C++ engine per started session on a random `127.0.0.1` port.
- Kills session engines when sessions end or the Rust process exits.
- Does not persist sessions across restarts.

Build a release binary:

```bash
cd server
cargo build --release
./target/release/server
```

### 4. Start the frontend

From the `frontend/` directory:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

Useful frontend commands:

```bash
npm run check     # Svelte/TypeScript checks
npm run build     # production build
npm run preview   # preview the built app
```

### Recommended startup order

1. **C++ engine** on `6050` for direct Simulate and single-player Game mode.
2. **Flask** on `6051` for login and account creation.
3. **Rust** on `7080` for multiplayer sessions and chat.
4. **Frontend** on `5173`.

Multiplayer does not use the `6050` engine directly: Rust spawns a private C++ engine per session. The `6050` engine is still useful for Simulate mode, the default frontend mode, and single-player Game mode.

## Frontend Modes

The top bar switches between **Edit Layout**, **Simulate**, and **Game**. The default mode is **Simulate**.

### Edit Layout

The editor is a 3D venue builder backed by `fairStore.svelte.ts`.

- Choose a preset or create a custom venue between 10 m and 150 m per side.
- Place stages, stalls, heater tents, and sitting areas.
- Draw paths and open areas.
- Adjust building sizes and labels.
- Define movement areas: free, staff-only, and no-entry.
- Save the layout arrangement locally.
- Inspect warnings such as invalid `ultraLarge` building usage.

The editor is local until a simulation is started. Starting Simulate serialises the active layout into the backend payload.

### Simulate

Simulate mode connects directly to the C++ engine.

- Visitor count is configurable from 10 to 500.
- The adapter clears the engine, sends venue bounds, obstacles, buildings, paths, and open areas, seeds visitors, assigns shops, and starts the simulation.
- The right-hand panel exposes **Start Crowd Simulation**, **Start**, **Pause**, and **Reset** controls.
- Live agents are rendered from `simulation.tick` messages.
- Queue counts come from agents whose state is `arrived` at a building.
- Served counts come from the tick message's `served` map.
- The top bar shows **Backend Connected** or **Backend Not Connected** based on the WebSocket `ping` / `state.get` check.

The adapter requires engine state version 4 or newer when movement areas are present. Older engines produce an explicit error asking you to rebuild and restart the C++ server.

### Game

Game mode is a separate winter-park builder and management game.

- Park size: 52 m × 52 m.
- Tile size: 4 m.
- Starting coins: 1,000.
- Categories: rides, food and stalls, tents and stage, paths, landscaping, and staff.
- Visitors enter through gates, join attraction queues, pay income, and leave after visiting several attractions.
- Rides wear out and can break down.
- Mechanics can be hired to repair rides; they cost wages and can quit if wages cannot be paid.
- Buildings can be upgraded if there is room.
- Selling returns half of the amount spent.
- The park is saved in `localStorage` under `markettwin-park-v1`.
- Game mode caps active visitors at 120 and draws at most 140 agents.

Game mode uses the C++ engine through the same adapter. It loads the park's buildings and obstacles with no pre-seeded crowd, then lets the game store add visitors and mechanics through `user.add` and assign them through `user.assignShop`.

### Multiplayer

Multiplayer is opened from the game's **Play together** panel.

- Login and sign-up go through Flask.
- Creating a park creates a Rust session and starts it immediately.
- Joining uses an invite link (`/?park=<session UUID>`) or the session UUID as the park code.
- The owner's browser is the authority for game state.
- Guests receive the owner's full park snapshots and send actions back to the owner.
- Roles control editing and management.
- Chat is available while in a session.

## Simulation Engine

### Per-connection worlds

The C++ server creates a `SimulationController` for every WebSocket connection. Each controller owns:

- a `CrowdManager`
- a `ShopManager`
- a road graph
- visitor walkways and staff walkways
- buildings, paths, open areas, and obstacles
- simulation status and tick counters

This means two direct browser connections to `ws://localhost:6050` do **not** share a world. Multiplayer sharing is provided by Rust: one session gets one C++ process, and all room members talk to that one engine through Rust.

### Navigation and movement

The navigation model uses a road graph of nodes and bidirectional edges.

- A* finds a route between graph nodes.
- `Road::connectBlocks()` adds nodes around free block corners and connects nodes that have a clear line of sight.
- Buildings and obstacles become blocks with a margin.
- Visitor walkways include building blocks and restricted zones.
- Staff walkways are more permissive: staff may cross staff-only zones.
- Venue bounds add a deep block just outside each side so people stay inside.
- `getNearestFree()` pushes people out of blocked areas after layout changes.
- `reroute()` runs after building, road, or obstacle edits and gives affected people new routes.
- Local avoidance steers around nearby people and slides along blocked edges.

### Buildings, queues, and ownership

- Building types include `Stall`, `HeaterTent`, `Stage`, and `Ride`.
- Sizes are `small`, `medium`, `large`, and `ultraLarge`.
- Buildings have footprints, entrances, exits, queue capacity, served counts, and an open/closed flag.
- Visitors join a building's queue when they arrive and are transferred into the building when there is space.
- The tick payload reports served counts per building.
- Changing a building's position or size releases its queue so people can reroute.
- Removing a building removes its shop and releases its people.
- Staff can remain at a closed building to repair it.

### Tick loop and snapshots

The default tick interval is 33 ms, roughly 30 ticks per second. The loop:

1. Computes elapsed time from the steady clock.
2. Ticks every connected session's controller.
3. Sends a `simulation.tick` message to that connection if the simulation is running.
4. Schedules the next tick.

The engine sends a `state.snapshot` immediately after a WebSocket connection is accepted. Layout-changing commands return `state.updated` with the new state.

### C++ WebSocket command reference

All commands are JSON objects with a `type`. Mutating commands may include a `requestId` and a `payload` object.

| Command | Payload | Result |
|---|---|---|
| `state.get` | none | `state.snapshot` |
| `ping` | none | `pong` |
| `simulation.start` | none | `state.updated` event `simulation.start` |
| `simulation.pause` | none | `state.updated` event `simulation.pause` |
| `simulation.reset` | none | `state.updated` event `simulation.reset` |
| `simulation.bounds` | `width`, `length` | `state.updated` event `simulation.bounds` |
| `user.add` | `id?`, `x`, `y`, `staff?` | `state.updated` event `user.add` |
| `user.update` | `userId` or `id`, `x?`, `y?` | `state.updated` event `user.update` |
| `user.remove` | `userId` or `id` | `state.updated` event `user.remove` |
| `user.leave` | `userId` or `id`, `x`, `y` | `state.updated` event `user.leave` |
| `user.assignShop` | `userId` or `id`, `buildingId?` | `state.updated` event `user.assignShop` |
| `road.clear` | none | `state.updated` event `road.clear` |
| `road.addNode` | `x`, `y` | `state.updated` event `road.addNode` |
| `road.addEdge` | `from`, `to` | `state.updated` event `road.addEdge` |
| `road.removeEdge` | `from`, `to` | `state.updated` event `road.removeEdge` |
| `road.removeNode` | `id` | `state.updated` event `road.removeNode` |
| `building.add` | `id?`, `buildingType`, `size`, `label?`, `x`, `y`, `widthM?`, `depthM?`, `open?` | `state.updated` event `building.add` |
| `building.update` | `id`, plus `x`, `y`, `size`, `label`, `open`, `widthM`, `depthM` as needed | `state.updated` event `building.update` |
| `building.remove` | `id` | `state.updated` event `building.remove` |
| `obstacle.add` | `id`, `x`, `y`, `widthM`, `depthM`, `zone?` | `state.updated` event `obstacle.add` |
| `obstacle.remove` | `id` | `state.updated` event `obstacle.remove` |
| `path.add` | `id?`, `x1`, `z1`, `x2`, `z2`, `widthM?` | `state.updated` event `path.add` |
| `path.remove` | `id` | `state.updated` event `path.remove` |
| `openArea.add` | `id?`, `x`, `z`, `widthM`, `lengthM` | `state.updated` event `openArea.add` |
| `openArea.remove` | `id` | `state.updated` event `openArea.remove` |
| `zone.remove` | `id` | Removes an open area or path |

Example:

```json
{
  "type": "building.add",
  "requestId": "web-a1-7",
  "payload": {
    "id": "stall-cocoa",
    "buildingType": "Stall",
    "size": "small",
    "label": "Hot Cocoa",
    "x": 10,
    "y": 12,
    "widthM": 3,
    "depthM": 2,
    "open": true
  }
}
```

## Backend APIs

### Flask API

Flask is mounted at `http://localhost:6051`.

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/test/` | none | Basic liveness response. |
| `GET` | `/api/simulation/health` | none | Reports `status`, backend name, and execution environment. |
| `POST` | `/api/simulation/start` | none | Starts a Python REST simulation from a layout payload. |
| `GET` | `/api/simulation/frames/<session_id>` | none | Advances the Python simulation one step and returns agents and telemetry. |
| `POST` | `/api/simulation/pause` | none | Pauses a Python simulation by `sessionId`. |
| `POST` | `/api/simulation/reset` | none | Removes a Python simulation session. |
| `POST` | `/api/auth/create` | none | Creates a user with `username`, `email`, and `password`. |
| `POST` | `/api/auth/login` | none | Returns an access token and `{ user_id, username }`. |

The Flask simulation routes are a separate REST simulation path. The main live frontend simulation uses the C++ WebSocket engine. The Flask path is useful for API-level tests and returns telemetry including maximum density, crush seconds, hotspot coordinates, and a congestion description.

Auth details:

- Users are stored in MongoDB database `Liquidity`, collection `users`.
- User fields: `user_id` (UUID primary key), `email`, `username`, `password_hash`.
- Passwords are hashed with Flask-Bcrypt.
- JWTs are HS256 access tokens with a one-hour expiry.
- The token includes `sub` (user UUID) and a `username` claim.

### Rust API

Rust is mounted at `http://localhost:7080` and nests all routes under `/sessions`.

| Method | Path | Description |
|---|---|---|
| `POST` | `/sessions/` | Create a session. Body: `{ "name": "..." }`. |
| `GET` | `/sessions/{session_id}` | Get session details and members. |
| `POST` | `/sessions/{session_id}/join` | Join a session as an Editor. |
| `POST` | `/sessions/{session_id}/leave` | Leave a session. The owner cannot leave; end instead. |
| `POST` | `/sessions/{session_id}/start` | Owner starts the session and spawns its C++ engine. |
| `POST` | `/sessions/{session_id}/end` | Owner ends the session and stops its engine. |
| `PATCH` | `/sessions/{session_id}/members/{member_id}` | Owner changes a member's role. Body: `{ "role": "Editor" }`. |
| `DELETE` | `/sessions/{session_id}/members/{member_id}` | Owner removes a member. |
| `GET` | `/sessions/{session_id}/ws` | Room WebSocket. |
| `GET` | `/sessions/{session_id}/chat` | Chat WebSocket. |

Every route is protected by JWT middleware. HTTP clients send:

```http
Authorization: Bearer <flask-access-token>
```

Browser WebSockets cannot set arbitrary headers, so the middleware also accepts:

```text
?token=<flask-access-token>
```

Rust session behaviour:

- Session IDs and member IDs are UUIDs.
- A session holds at most 8 players.
- The creator is the Owner.
- New joiners become Editors.
- The Owner can start/end the session, change roles, and remove members.
- Editors can edit the layout and perform game actions.
- Viewers can watch and chat but cannot edit.
- Ownership cannot be transferred, and a member cannot change their own role.
- Sessions, rooms, members, and engines are in memory and are lost when Rust restarts.

## WebSocket Protocols

### Direct C++ protocol

Connect to `ws://localhost:6050` (or `VITE_WS_URL`).

The server sends an initial snapshot:

```json
{
  "type": "state.snapshot",
  "seq": 1,
  "state": {
    "users": [],
    "road": { "nodes": [], "edges": [] },
    "buildings": [],
    "paths": [],
    "openAreas": [],
    "obstacles": [],
    "version": 4,
    "simulation": { "status": "idle", "tick": 0 }
  }
}
```

A running simulation sends ticks:

```json
{
  "type": "simulation.tick",
  "seq": 42,
  "tick": 41,
  "users": [
    {
      "id": "fair-visitor-winter-plaza-square-1",
      "x": 12.5,
      "y": 9.25,
      "targetBuildingId": "b-stl-1",
      "state": "moving"
    }
  ],
  "served": {
    "b-stl-1": 7
  }
}
```

Mutating commands return a full updated state:

```json
{
  "type": "state.updated",
  "seq": 43,
  "event": "building.update",
  "requestId": "web-a1-8",
  "state": { "version": 4, "users": [], "road": {}, "buildings": [] }
}
```

Errors look like:

```json
{
  "type": "error",
  "requestId": "web-a1-8",
  "message": "Building not found"
}
```

### Rust room protocol

Connect to:

```text
ws://localhost:7080/sessions/<session-id>/ws?token=<jwt>
```

The first message is `room.welcome`:

```json
{
  "type": "room.welcome",
  "member_id": "uuid",
  "session": {
    "session_id": "uuid",
    "owner_id": "uuid",
    "name": "Our park",
    "status": "Active",
    "max_players": 8
  },
  "members": [],
  "online": [],
  "park": null,
  "game": null
}
```

Room events include:

- `member.joined`, `member.left`
- `member.online`, `member.offline`
- `member.role`
- `session.started`, `session.ended`
- `game.park`, `game.action`
- `state.snapshot`, `state.updated`, `simulation.tick` (proxied from the session engine)
- `pong`
- `error`

`ping` / `pong`:

```json
{ "type": "ping", "requestId": "web-a1-1" }
```

`state.get`:

- If the session engine is running, Rust forwards it to the engine.
- If the engine is not running, Rust replies with the latest stored park.

Editing messages are forwarded to the session engine only when the sender is an Owner or Editor. Viewers receive an error.

Game messages stay in the room and are not sent to the engine:

```json
{
  "type": "game.park",
  "park": {
    "items": [],
    "tiles": {},
    "zones": {},
    "stats": {},
    "coins": 1000,
    "mechanics": 0,
    "paused": false,
    "incomePerMinute": 0,
    "repairs": {}
  }
}
```

```json
{
  "type": "game.action",
  "name": "place",
  "args": [10, 12, { "key": "cocoa", "size": "small", "moveId": null }]
}
```

Only the Owner can send `game.park`. Owners and Editors can send `game.action`. The owner's browser applies the action and broadcasts the resulting park.

### Chat protocol

Connect to:

```text
ws://localhost:7080/sessions/<session-id>/chat?token=<jwt>
```

Send:

```json
{ "message": "Meet at the ferris wheel" }
```

Receive from other members:

```json
{
  "type": "chat.message",
  "id": "uuid",
  "sender_member_id": "uuid",
  "message": "Meet at the ferris wheel",
  "timestamp": 1760000000000
}
```

Chat rules:

- Messages are trimmed and must be 1–50 characters.
- Empty or oversized messages return an error.
- The server sends a message to other connected members, not back to the sender.
- The frontend adds the sender's own message locally and keeps the latest 100 messages.
- Chat history is not persisted.

## Multiplayer and Chat

### Login and sessions

1. Open **Game** and choose **Play together**.
2. Create an account or log in. Flask returns a JWT.
3. Create a park, or paste a park code or invite link.
4. Creating a park makes the player the Owner and starts the session immediately.
5. Joining a session adds the player as an Editor.
6. The Owner can start a waiting session, change roles, remove members, or end the session.
7. Members can leave; the Owner must end the session instead.

### Invite links

**Copy invite link** in the **Play together** panel copies `<site origin>/?park=<session UUID>`. Opening it starts Game mode, asks for a login if needed, and then asks before joining. A player who is already in another park has to leave or end it first.

- The link uses the address the sender has open, so a `localhost` link only works on that machine.
- A deployed frontend needs `VITE_AUTH_URL` and `VITE_ROOM_URL` set at build time, and its origin listed in Flask's `CORS_ORIGINS`.
- Links stop working when the park ends or the Rust server restarts, because sessions are kept in memory.
- Anyone with the link and an account can join as an Editor, up to 8 players per park.

### Roles

| Role | Edit layout | Send game actions | Manage members | Start/end | Chat |
|---|---|---|---|---|---|
| Owner | Yes | Yes | Yes | Yes | Yes |
| Editor | Yes | Yes | No | No | Yes |
| Viewer | No | No | No | No | Yes |

### Shared park model

The Owner's browser is the game authority.

- The owner's game store sends `game.park` snapshots to Rust.
- Rust stores the latest game park in the session and broadcasts it to the room.
- Guests set `gameStore.guest = true` and render the owner's park.
- Guest actions such as placing, upgrading, selling, repairing, hiring, painting, and pausing are sent as `game.action`.
- The owner applies the action locally and saves/broadcasts the resulting park.
- New members receive the latest park in `room.welcome`.

The C++ engine remains responsible for visitor movement and queue simulation. The game state itself lives in the owner's browser and Rust's in-memory session.

### Chat

Chat is independent of the room WebSocket.

- Each member opens `/sessions/{id}/chat`.
- The chat service registers a sender per member.
- Messages are delivered to other members only.
- The 50-character limit is enforced on both client and server.
- If the chat socket closes, the frontend attempts one reconnect.

## Game Mode

Game mode is a full park-building loop on top of the crowd engine.

### Park and economy

- 52 m × 52 m park.
- 4 m tiles.
- 1,000 starting coins.
- Visitors pay income when a building serves them.
- Income per minute is calculated from the last 60 seconds, including wages.
- Selling an item returns half of its total spent value.
- The park saves to `localStorage` under `markettwin-park-v1`.

### Buildable content

- **Rides** — Spinning Cups, Swinging Ship, Ferris Wheel.
- **Food and stalls** — Hot Cocoa, Popcorn, Gift Shop, Carnival Game.
- **Tents and stage** — Warming Tent, Show Stage.
- **Paths** — Path, Plaza, Gate, No Entry, Staff Only, Free, Remove.
- **Landscaping** — Little Fir, Tall Pine, Winter Oak, Globe Lamp, Gas Lamp, Decorative Gate.
- **Staff** — Mechanics.

### Visitors and queues

- Each attraction has a visitor capacity and a queue area in front.
- Visitors arrive through gates and choose attractions.
- Visitors leave after visiting several attractions.
- The game caps active visitors at 120.
- The 3D canvas draws at most 140 agents.
- Queue counts are derived from agents in the `arrived` state at a building.
- Served counts come from the engine's `served` map.

### Ride upkeep and mechanics

- Rides wear down as they serve visitors.
- A ride can break down and close.
- A broken ride can be repaired manually for a price.
- Mechanics can be hired, cost wages, and repair broken rides over time.
- If there are not enough coins for wages, mechanics can quit.
- Up to 5 mechanics can be employed.

### Shared parks

- The Owner runs the simulation and sends park snapshots.
- Guests see the shared park and can request actions if they are Editors.
- Viewers cannot change the park.
- Leaving a shared park restores the browser's own saved park.

## Performance Notes

The engine and server include several optimisations for real-time crowd updates:

- **Configurable tick rate** — default 33 ms, adjustable with `WS_TICK_MS` or `--tick-ms`.
- **Fast tick serialisation** — `simulation.tick` is written with lightweight JSON helpers rather than rebuilding a full Boost.JSON object for every agent.
- **Shared immutable message buffers** — outbound messages use `std::shared_ptr<const std::string>` so a message can be queued without copying its payload.
- **Bounded write queues** — each connection has a 256-message queue; a client that cannot keep up is disconnected instead of growing memory without limit.
- **Strands** — each WebSocket connection serialises its own read/write work, while simulation state is processed on a dedicated state strand.
- **Bounded I/O threads** — the C++ server uses up to 4 I/O threads.
- **`TCP_NODELAY`** — enabled on accepted sockets to reduce latency for small tick messages.
- **Rust broadcast channel** — room messages use a Tokio broadcast channel with capacity 256.
- **Game caps** — 120 active visitors and 140 drawn agents keep the browser-side game responsive.

An earlier internal 1,000-user benchmark measured roughly:

- Tick time: about **108 ms → 35.7 ms**
- Tick payload: about **69 KB → 65 KB**

These numbers are environment-dependent and are not a guarantee. Re-run benchmarks on the target hardware.

## Troubleshooting

### Rust fails with `Port is in use`

Port `7070` is often occupied by AnyDesk. The Rust server now defaults to `7080`. If `7080` is also occupied:

```bash
cd server
PORT=7081 cargo run
```

Then update `frontend/.env`:

```env
VITE_ROOM_URL=http://localhost:7081
```

Do not stop AnyDesk if you need remote access.

### Flask auth routes are missing

Check both variables are present before starting Flask:

```env
JWT_SECRET_KEY=...
DB_URI=...
```

The auth blueprint is only registered when both exist.

### Login returns `401` after migration

The current `User` model expects:

```text
user_id, email, username, password_hash
```

Older MongoDB documents may still contain fields such as `business_id`, `name`, and `role`. MongoEngine is strict and raises `FieldDoesNotExist` when it loads them. Migrate the legacy document to the current schema or remove it, then retry login.

### Rust returns `401` for every request

- Confirm `JWT_SECRET_KEY` is set.
- Confirm Flask and Rust use the **same** secret.
- Confirm the token has not expired (Flask tokens last one hour).
- For WebSockets, confirm the token is present in the query string.

### Frontend says the backend is not connected

- Confirm the C++ engine is running on `6050`.
- Confirm `frontend/.env` contains `VITE_WS_URL=ws://localhost:6050`.
- Check that Vite was restarted after changing `frontend/.env`.
- Remember that Vite does **not** read `VITE_*` variables from the repository-root `.env`.

### `MARKETTWIN_WS_HOST` fails to start

`MARKETTWIN_WS_HOST` is a bind address, not a URL.

Correct:

```bash
MARKETTWIN_WS_HOST=127.0.0.1
```

Incorrect:

```bash
MARKETTWIN_WS_HOST=ws://localhost:7070
```

The C++ engine passes the value to `asio::ip::make_address`, so a URL will fail.

### Rust cannot start the C++ engine

- Build the engine first.
- Check `ENGINE_BIN`.
- The default `../core/build/WinterHacks` works when Rust is started from `server/`.
- If starting Rust from the repository root, use `ENGINE_BIN=core/build/WinterHacks`.
- Make sure the binary is executable.

### Simulation says the server is too old

The frontend requires engine state version 4 for movement areas. Rebuild and restart the C++ engine:

```bash
cmake --build core/build --config Release
./core/build/WinterHacks
```

### Game mode says visitors cannot come in

The game store needs a working C++ engine. Check:

- The C++ engine is running.
- `VITE_WS_URL` is correct.
- The engine binary is the current build.
- The Rust-managed session engine started successfully, if playing multiplayer.

### `PORT` collisions between Flask and Rust

Flask and Rust both read `PORT`. Do not set one shared `PORT` in the root `.env`. Prefer their defaults:

- Flask: `6051`
- Rust: `7080`

Or override per process:

```bash
PORT=6051 python -m backend
```

```bash
cd server
PORT=7080 cargo run
```

### CORS errors from Flask

Set `CORS_ORIGINS` to the exact frontend origins, including scheme and port:

```env
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

Restart Flask after changing it.

## Development Notes

- The C++ build output lives in `core/build/` and is ignored by Git.
- Rust build output lives in `server/target/` and is ignored by Git.
- The Python virtual environment lives in `venv/` and is ignored by Git.
- `.env` and `*.pyc` are ignored.
- Run `npm run check` before committing frontend changes.
- Run `cargo test` in `server/` for the Rust service tests.
- Keep the C++ engine, Flask, Rust, and frontend on the same API/protocol version when changing message shapes.
- Multiplayer sessions are in memory only; restarting Rust ends all rooms and their engines.
- Do not commit database credentials, JWT secrets, or real `.env` files.

### Production notes

- [infra/README.md](infra/README.md) describes the AWS setup: CloudFront, S3, ECR, EC2 and deploys from GitHub Actions.
- All backend images come from the root `Dockerfile`. The `rust` image contains the C++ engine, because Rust starts one per session inside its own container.
- To run the same containers locally, build the frontend and run `docker compose up --build`, then open `http://localhost:8080`. For this, `frontend/.env` needs `VITE_AUTH_URL=http://localhost:8080`, `VITE_ROOM_URL=http://localhost:8080` and `VITE_WS_URL=ws://localhost:8080/engine`.
- Use `https://` / `wss://` URLs in the production frontend build.
- Use a strong, unique `JWT_SECRET_KEY` shared by Flask and Rust.
- Run one Rust server only. Rooms and engines live in its memory, so a restart ends them.
