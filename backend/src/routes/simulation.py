from __future__ import annotations

import math
import os
import random
import threading
import time
import uuid
from dataclasses import dataclass, field
from typing import Any

from flask import Blueprint, jsonify, request

simulation_bp = Blueprint("simulation", __name__, url_prefix="/api/simulation")


def detect_execution_environment() -> str:
    """Return 'aws' if running in an AWS runtime or explicitly configured, else 'local'."""
    explicit = os.getenv("EXECUTION_BACKEND", "").strip().lower()
    if explicit in ("aws", "local"):
        return explicit
    aws_markers = (
        "AWS_EXECUTION_ENV",
        "AWS_LAMBDA_FUNCTION_NAME",
        "ECS_CONTAINER_METADATA_URI",
        "ECS_CONTAINER_METADATA_URI_V4",
        "AWS_BATCH_JOB_ID",
    )
    if any(os.getenv(k) for k in aws_markers):
        return "aws"
    return "local"


@dataclass
class Agent:
    id: str
    x: float
    z: float
    vx: float
    vz: float
    target_x: float
    target_z: float
    speed: float


@dataclass
class SimSession:
    session_id: str
    payload: dict[str, Any]
    width_m: float
    length_m: float
    obstacles: list[tuple[float, float, float, float]]
    targets: list[tuple[float, float]]
    agents: list[Agent] = field(default_factory=list)
    status: str = "running"
    tick: int = 0
    crush_seconds: float = 0.0
    max_density: float = 0.0
    hotspot_x: float = 0.0
    hotspot_z: float = 0.0
    congestion_cause: str = "No congestion detected yet."
    created_at: float = field(default_factory=time.time)
    last_step_at: float = field(default_factory=time.time)


_SESSIONS: dict[str, SimSession] = {}
_LOCK = threading.Lock()


def _extract_obstacles(payload: dict[str, Any]) -> list[tuple[float, float, float, float]]:
    obstacles: list[tuple[float, float, float, float]] = []
    for b in payload.get("buildings", []):
        pos = b.get("positionM", {})
        fp = b.get("footprintM", {})
        cx = float(pos.get("x", 0.0))
        cz = float(pos.get("z", 0.0))
        w = float(fp.get("widthM", 2.0))
        d = float(fp.get("depthM", 2.0))
        obstacles.append((cx - w / 2.0, cz - d / 2.0, cx + w / 2.0, cz + d / 2.0))
    return obstacles


def _extract_targets(payload: dict[str, Any], width_m: float, length_m: float) -> list[tuple[float, float]]:
    targets: list[tuple[float, float]] = []
    for b in payload.get("buildings", []):
        pos = b.get("positionM", {})
        targets.append((float(pos.get("x", width_m / 2.0)), float(pos.get("z", length_m / 2.0))))
    for p in payload.get("zones", {}).get("paths", []):
        start = p.get("startM", {})
        end = p.get("endM", {})
        targets.append((float(start.get("x", width_m / 2.0)), float(start.get("z", length_m / 2.0))))
        targets.append((float(end.get("x", width_m / 2.0)), float(end.get("z", length_m / 2.0))))
    if not targets:
        targets.append((width_m / 2.0, length_m / 2.0))
    return targets


def _point_in_obstacles(x: float, z: float, obstacles: list[tuple[float, float, float, float]], margin: float = 0.4) -> bool:
    for min_x, min_z, max_x, max_z in obstacles:
        if (min_x - margin) <= x <= (max_x + margin) and (min_z - margin) <= z <= (max_z + margin):
            return True
    return False


def _spawn_agents(payload: dict[str, Any], width_m: float, length_m: float, obstacles: list[tuple[float, float, float, float]], targets: list[tuple[float, float]]) -> list[Agent]:
    rng = random.Random(hash(payload.get("layoutId", "fair")) & 0xFFFFFFFF)
    area = max(100.0, width_m * length_m)
    num_agents = max(60, min(350, int(area * 0.14)))

    open_areas = payload.get("zones", {}).get("openAreas", [])
    agents: list[Agent] = []

    for i in range(num_agents):
        x, z = width_m * 0.5, length_m * 0.5
        for _ in range(25):
            if open_areas:
                oa = rng.choice(open_areas)
                ox = float(oa.get("xM", 0.0))
                oz = float(oa.get("zM", 0.0))
                ow = max(1.0, float(oa.get("widthM", width_m)))
                ol = max(1.0, float(oa.get("lengthM", length_m)))
                cx = ox + rng.random() * ow
                cz = oz + rng.random() * ol
            else:
                cx = 1.0 + rng.random() * max(1.0, width_m - 2.0)
                cz = 1.0 + rng.random() * max(1.0, length_m - 2.0)
            cx = max(0.8, min(width_m - 0.8, cx))
            cz = max(0.8, min(length_m - 0.8, cz))
            if not _point_in_obstacles(cx, cz, obstacles):
                x, z = cx, cz
                break

        tx, tz = rng.choice(targets)
        agents.append(
            Agent(
                id=f"a-{i + 1}",
                x=x,
                z=z,
                vx=0.0,
                vz=0.0,
                target_x=tx,
                target_z=tz,
                speed=0.9 + rng.random() * 0.65,
            )
        )
    return agents


def _step_session(session: SimSession, dt: float = 0.25) -> None:
    if session.status != "running":
        return

    rng = random.Random(session.tick + 17)
    w = session.width_m
    l = session.length_m
    obstacles = session.obstacles

    for ag in session.agents:
        dx = ag.target_x - ag.x
        dz = ag.target_z - ag.z
        dist = math.hypot(dx, dz)
        if dist < 2.2 and session.targets:
            ntx, ntz = rng.choice(session.targets)
            ag.target_x = max(1.0, min(w - 1.0, ntx + (rng.random() - 0.5) * 3.0))
            ag.target_z = max(1.0, min(l - 1.0, ntz + (rng.random() - 0.5) * 3.0))
            dx = ag.target_x - ag.x
            dz = ag.target_z - ag.z
            dist = max(0.001, math.hypot(dx, dz))

        ux = dx / max(0.001, dist)
        uz = dz / max(0.001, dist)

        # Slight social wander
        ux += (rng.random() - 0.5) * 0.35
        uz += (rng.random() - 0.5) * 0.35
        norm = max(0.001, math.hypot(ux, uz))
        ux /= norm
        uz /= norm

        nx = max(0.6, min(w - 0.6, ag.x + ux * ag.speed * dt))
        nz = max(0.6, min(l - 0.6, ag.z + uz * ag.speed * dt))

        if _point_in_obstacles(nx, nz, obstacles, margin=0.35):
            # Slide tangentially along obstacle
            if not _point_in_obstacles(nx, ag.z, obstacles, margin=0.35):
                nz = ag.z
            elif not _point_in_obstacles(ag.x, nz, obstacles, margin=0.35):
                nx = ag.x
            else:
                nx, nz = ag.x, ag.z
                if session.targets:
                    ag.target_x, ag.target_z = rng.choice(session.targets)

        ag.vx = (nx - ag.x) / dt
        ag.vz = (nz - ag.z) / dt
        ag.x = nx
        ag.z = nz

    session.tick += 1
    session.last_step_at = time.time()
    _update_telemetry(session, dt)


def _update_telemetry(session: SimSession, dt: float) -> None:
    """Compute 2m x 2m cell crowd density, actual elapsed crush seconds, hotspot, and cause."""
    cell_size = 2.0
    cell_area = cell_size * cell_size
    counts: dict[tuple[int, int], int] = {}
    for ag in session.agents:
        cx = int(ag.x // cell_size)
        cz = int(ag.z // cell_size)
        counts[(cx, cz)] = counts.get((cx, cz), 0) + 1

    step_max = 0.0
    hot_cell = (0, 0)
    for cell, cnt in counts.items():
        d = cnt / cell_area
        if d > step_max:
            step_max = d
            hot_cell = cell

    if step_max >= session.max_density:
        session.max_density = round(step_max, 2)
        session.hotspot_x = round((hot_cell[0] + 0.5) * cell_size, 1)
        session.hotspot_z = round((hot_cell[1] + 0.5) * cell_size, 1)

    # Actual elapsed time where ANY cell exceeds dangerous density (>= 4.0 ppl/m^2)
    if step_max >= 4.0:
        session.crush_seconds = round(session.crush_seconds + dt, 2)

    buildings = session.payload.get("buildings", [])
    nearest_label = "central walkway"
    nearest_dist = 1e9
    for b in buildings:
        pos = b.get("positionM", {})
        bx = float(pos.get("x", 0.0))
        bz = float(pos.get("z", 0.0))
        d = math.hypot(bx - session.hotspot_x, bz - session.hotspot_z)
        if d < nearest_dist:
            nearest_dist = d
            nearest_label = b.get("label") or b.get("buildingType") or "building"

    if session.max_density >= 4.0:
        session.congestion_cause = (
            f"Dangerous crowd buildup ({session.max_density} ppl/m²) near {nearest_label} "
            f"at ({session.hotspot_x}m, {session.hotspot_z}m) due to narrow corridor flow."
        )
    elif session.max_density >= 2.0:
        session.congestion_cause = (
            f"Moderate crowd convergence ({session.max_density} ppl/m²) near {nearest_label} "
            f"at ({session.hotspot_x}m, {session.hotspot_z}m)."
        )
    else:
        session.congestion_cause = (
            f"Crowd flow is smooth (peak {session.max_density} ppl/m² near {nearest_label})."
        )


def _serialize_telemetry(session: SimSession) -> dict[str, Any]:
    return {
        "maxDensity": session.max_density,
        "crushSeconds": session.crush_seconds,
        "hotspot": {"x": session.hotspot_x, "z": session.hotspot_z},
        "congestionCause": session.congestion_cause,
    }


def _serialize_agents(agents: list[Agent]) -> list[dict[str, Any]]:
    return [{"id": a.id, "x": round(a.x, 3), "z": round(a.z, 3)} for a in agents]


@simulation_bp.get("/health")
def health():
    return jsonify({
        "status": "ok",
        "backend": "python-flask",
        "executionEnvironment": detect_execution_environment(),
    }), 200


@simulation_bp.post("/start")
def start_simulation():
    payload = request.get_json(silent=True) or {}
    dims = payload.get("dimensionsM", {})
    width_m = max(10.0, float(dims.get("width", 36.0)))
    length_m = max(10.0, float(dims.get("length", 36.0)))

    obstacles = _extract_obstacles(payload)
    targets = _extract_targets(payload, width_m, length_m)
    agents = _spawn_agents(payload, width_m, length_m, obstacles, targets)

    session_id = f"sim-{uuid.uuid4().hex[:10]}"
    session = SimSession(
        session_id=session_id,
        payload=payload,
        width_m=width_m,
        length_m=length_m,
        obstacles=obstacles,
        targets=targets,
        agents=agents,
        status="running",
        tick=0,
    )
    _step_session(session)

    with _LOCK:
        _SESSIONS[session_id] = session

    return jsonify({
        "sessionId": session.session_id,
        "status": session.status,
        "tick": session.tick,
        "agents": _serialize_agents(session.agents),
        "telemetry": _serialize_telemetry(session),
        "executionEnvironment": detect_execution_environment(),
        "backend": "python-flask",
    }), 200


@simulation_bp.get("/frames/<session_id>")
def get_frames(session_id: str):
    with _LOCK:
        session = _SESSIONS.get(session_id)
        if not session:
            return jsonify({"error": "Simulation session not found"}), 404
        _step_session(session)
        return jsonify({
            "sessionId": session.session_id,
            "status": session.status,
            "tick": session.tick,
            "agents": _serialize_agents(session.agents),
            "telemetry": _serialize_telemetry(session),
            "executionEnvironment": detect_execution_environment(),
            "backend": "python-flask",
        }), 200


@simulation_bp.post("/pause")
def pause_simulation():
    body = request.get_json(silent=True) or {}
    session_id = body.get("sessionId")
    with _LOCK:
        session = _SESSIONS.get(session_id) if session_id else None
        if not session:
            return jsonify({"error": "Simulation session not found"}), 404
        session.status = "paused"
        return jsonify({
            "sessionId": session.session_id,
            "status": session.status,
            "tick": session.tick,
            "executionEnvironment": detect_execution_environment(),
        }), 200


@simulation_bp.post("/reset")
def reset_simulation():
    body = request.get_json(silent=True) or {}
    session_id = body.get("sessionId")
    with _LOCK:
        if session_id and session_id in _SESSIONS:
            del _SESSIONS[session_id]
    return jsonify({
        "status": "idle",
        "tick": 0,
        "agents": [],
        "executionEnvironment": detect_execution_environment(),
    }), 200
