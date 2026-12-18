# MarketTwin

**MarketTwin** is a 3D crowd-simulation frontend for winter markets, festivals, and large public events. It connects interactive venue layouts to the C++ crowd engine and displays live agent movement.

## What MarketTwin Does

- **3D Venue Layout & Presets:** Inspect and edit winter event layouts (stages, stalls, heater tents, walkways, and open areas) in real time.
- **Live Crowd Simulation:** Sends the venue layout to the C++ crowd engine over WebSocket and streams live agent positions back to the 3D viewport.
- **Backend status:** The frontend checks the WebSocket connection with the server's `ping` message and displays whether it is connected.

## Technologies Used

- **Frontend:** Svelte 5, SvelteKit, TypeScript, Three.js, Vite
- **Backend:** C++17 crowd and WebSocket engine (`core/`, Boost.Asio / Boost.Beast / Boost.JSON)

## Project Structure

```text
Liquidity/
├── core/                     # C++ crowd engine and WebSocket server (port 6050)
├── frontend/                 # SvelteKit + Three.js 3D web application
│   ├── src/
│   │   ├── routes/           # Main SvelteKit page & layout
│   │   └── lib/
│   │       ├── api/          # simAdapter.ts (C++ WebSocket adapter)
│   │       ├── components/   # TopBar, FairCanvas3D, SimulatePanel, EditSidebar, etc.
│   │       ├── data/         # Event presets (fairPresets.ts, presets.ts)
│   │       ├── sim/          # Local simulation & validation helpers
│   │       ├── stores/       # fairStore.svelte.ts
│   │       └── types/        # TypeScript definitions
└── README.md
```
### How the crowd is managed
both CrowdManager and ShopManager are singletons
<img width="2142" height="975" alt="image" src="https://github.com/user-attachments/assets/31ffce8b-5b49-42c8-aa0f-1bd40a785aaa" />


## Installation Instructions

### Prerequisites

- **Node.js** 20+ and **npm**
- **C++17 compiler**, **CMake** 3.16+, and **Boost 1.75+** with Asio, Beast, and JSON

### 1. Build the WebSocket Backend

From the repository root, configure and build the C++ engine:

```bash
cmake -S core -B core/build
cmake --build core/build --config Release
```

### 2. Install Frontend Dependencies

```bash
cd frontend
npm install
```

Set `VITE_WS_URL` in `frontend/.env` to the WebSocket URL. The included `frontend/.env.example` points to the local server at `ws://localhost:6050`.

## How to Start the Backend

From the repository root, run the compiled C++ server. On Windows:

```bash
./core/build/Release/WinterHacks.exe
```

On Linux or macOS, run `./core/build/WinterHacks`. The WebSocket server listens on port `6050`; the frontend verifies it using the protocol's `ping` message. For a remote deployment, set `VITE_WS_URL` to the server's `wss://` endpoint.

## How to Start the Frontend

From the `frontend/` directory:

```bash
npm run dev
```

Open `http://localhost:5173` in your browser.

To connect the frontend to a remote backend, update `frontend/.env`:

```env
VITE_WS_URL=wss://your-websocket-host.example.com
```

## How to Run the Simulation

1. Open `http://localhost:5173` in your browser (starts directly in **Simulate** mode on the default plaza layout).
2. Click **Start Crowd Simulation** (or **Start**) in the right-hand panel.
3. Watch the live crowd agents move in the 3D scene and check the backend connection indicator.
4. Switch to **Edit Layout** in the top bar (or click **Presets / Custom**) at any time to customize stalls, paths, or venue dimensions.
