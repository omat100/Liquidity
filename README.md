# MarketTwin

**MarketTwin** is a 3D crowd-safety digital twin for winter markets, festivals, and large public events. It simulates crowd flow over interactive venue layouts, pinpoints dangerous congestion hotspots, and lets organizers apply safety-checked layout fixes and compare before-and-after risk metrics.

## What MarketTwin Does

- **3D Venue Layout & Presets:** Inspect and edit winter event layouts (stages, stalls, heater tents, walkways, and open areas) in real time.
- **Live Crowd Simulation:** Sends the venue layout to the Python simulation backend (running either **locally on your computer** or **through AWS**) and streams live agent positions back to the 3D viewport.
- **Interpretable Safety Telemetry:** Computes maximum crowd density (`ppl/m²`), actual elapsed crush time (`s` during which any area exceeds `4.0 ppl/m²`), the most dangerous hotspot coordinates, and a plain-English congestion cause.
- **One-Click Safety Fix & Before/After Comparison:** Automatically widens narrow walkways and shifts bottlenecked stalls, re-runs the simulation, and reports what changed and how much risk decreased.
- **Transparent Execution Indicator:** Clearly displays whether the active simulation is running **Local Computer** (`http://localhost:6050`) or **AWS Cloud** (`VITE_API_BASE_URL`).

## Technologies Used

- **Frontend:** Svelte 5, SvelteKit, TypeScript, Three.js, Vite
- **Backend:** Python, Flask, Flask-CORS (with optional MongoDB / Flask-JWT-Extended auth)
- **Experimental / Core:** C++17 crowd & WebSocket engine (`core/`, Boost.Asio / Boost.Beast / Boost.JSON)

## Project Structure

```text
Liquidity/
├── backend/                  # Python Flask simulation & API server
│   ├── __main__.py           # App entrypoint (port 6050)
│   └── src/
│       ├── routes/
│       │   ├── simulation.py # /api/simulation/start, frames, pause, reset, health
│       │   └── test.py       # /api/test/ health check
│       ├── auth/             # Optional JWT auth (requires DB_URI & JWT_SECRET_KEY)
│       ├── db/               # Optional MongoDB connection
│       └── models/           # Data models
├── frontend/                 # SvelteKit + Three.js 3D web application
│   ├── src/
│   │   ├── routes/           # Main SvelteKit page & layout
│   │   └── lib/
│   │       ├── api/          # simAdapter.ts (backend REST) & client.ts
│   │       ├── components/   # TopBar, FairCanvas3D, SimulatePanel, EditSidebar, etc.
│   │       ├── data/         # Event presets (fairPresets.ts, presets.ts)
│   │       ├── sim/          # Local simulation & validation helpers
│   │       ├── stores/       # fairStore.svelte.ts
│   │       └── types/        # TypeScript definitions
├── core/                     # Experimental C++17 WebSocket crowd engine
├── requirements.txt          # Python dependencies
└── README.md
```

## Installation Instructions

### Prerequisites

- **Node.js** 20+ and **npm**
- **Python** 3.10+ and **pip**

### 1. Install Backend Dependencies

From the repository root:

```bash
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
```

The repository includes a local `.env` with development defaults. Copy `.env.example` when setting up a fresh checkout. MongoDB-backed authentication is optional; leave `DB_URI` and `JWT_SECRET_KEY` empty to keep it disabled. To enable it, set both to a MongoDB connection URI and a long random signing key.

### 2. Install Frontend Dependencies

```bash
cd frontend
npm install
```

The frontend includes `frontend/.env` for local development. For a fresh checkout, copy `frontend/.env.example`; set `VITE_API_BASE_URL` to the backend origin (for example `http://localhost:6050`). The backend's `CORS_ORIGINS` must include the frontend origin.

## How to Start the Backend

From the repository root (with your virtual environment activated):

```bash
python -m backend
```

The simulation server starts on `http://localhost:6050`. Check the connection at `http://localhost:6050/api/simulation/health`.

- To run in **AWS mode**, deploy this Flask backend with the same `/api/simulation/*` routes, set `EXECUTION_BACKEND=aws`, and point the frontend's `VITE_API_BASE_URL` to that backend origin. The frontend does not configure AWS resources or credentials.

## How to Start the Frontend

From the `frontend/` directory:

```bash
npm run dev
```

Open `http://localhost:5173` in your browser.

To connect the frontend to a remote backend instead of `http://localhost:6050`, update `frontend/.env`:

```env
VITE_API_BASE_URL=https://your-aws-api-endpoint.amazonaws.com
```

## How to Run the Simulation

1. Open `http://localhost:5173` in your browser (starts directly in **Simulate** mode on the default plaza layout).
2. Click **Run Stress Test** (or **Start**) in the right-hand panel.
3. Watch the live crowd agents move in the 3D scene and check the **Execution** badge (`Local Computer` or `AWS Cloud`).
4. Review **Safety Telemetry**: Max Crowd Density, Elapsed Crush Time, Most Dangerous Location, and Congestion Cause.
5. Click **Apply Safety Fix & Compare** to widen congested corridors, re-run the simulation, and inspect the **Before vs. After Fix** risk reduction summary.
6. Switch to **Edit Layout** in the top bar (or click **Presets / Custom**) at any time to customize stalls, paths, or venue dimensions.
