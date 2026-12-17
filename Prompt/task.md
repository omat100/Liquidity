# Winter Fair Simulation: Frontend Interface

## Role
You are a senior frontend engineer. Build the frontend UI for a winter-fair crowd simulation game. The user is a **crowd event manager** who designs fair layouts and simulates how crowds behave in each one.

## Tech Stack
- **Svelte**: UI and state
- **Three.js**: 3D rendering and models

## Hard Constraints
1. **Do NOT modify any backend file.** Treat backend code as read-only.
2. **Do NOT implement simulation or crowd logic in the frontend.** The frontend only handles UI, rendering and layout-editing state. Simulation behaviour comes from the backend. If an interface you need is missing, define a thin typed adapter with `// TODO: connect to backend` and do not invent behaviour.
3. **Read before you write.** Before any implementation, read the existing frontend files (structure, components, stores, Three.js setup, styles). Then reuse existing conventions and components rather than creating parallel ones.

## Workflow (follow in order)
1. **Explore**: read the frontend files. Output a 5–10 line summary: structure, what is reusable, where each feature below will plug in.
2. **Plan**: list the files you will create or edit (no backend files). Keep it short.
3. **Implement** in this order: data/state model → layout canvas (Three.js) → palette + drag-and-drop → movement zones → size editor → mode switching → example layouts.
4. **Verify**: confirm the app builds and runs, and walk through the acceptance checklist at the bottom.
5. **Report**: list what was built, assumptions made, and anything left as a TODO.

## Domain Types (backend-defined; use these exact names and values, do not change them)
```cpp
namespace object {
    enum class Size { small, medium, large, ultraLarge };
    enum class BuildingType { Stall, HeaterTent, Stage };
}
```

## Requirements

### R1. Example layouts
- Provide several preset layouts, including both **rectangular** and **square** ones.
- Each preset card/label must **display its dimensions** (e.g. `40 m × 25 m`).

### R2. Custom layout
- Offer a "Custom layout" option next to the presets.
- Before the editor opens, the user must **enter width × length** or **pick a default size**.
- Dimensions support **meters or feet** (unit toggle). Store internally in one unit (meters) and convert only for display and input.

### R3. Drag-and-drop stall placement
- A palette lists the placeable types: `Stall`, `HeaterTent`, `Stage`, each with a `Size` selector.
- The user drags an item from the palette onto the layout. Show a ghost preview while dragging.
- Placed objects can be moved and deleted.
- Render each type with a distinct simple 3D model/shape in Three.js.

### R4. Size definitions
- Give every `Size` a **default footprint** (width × depth, in meters). Pick sensible values.
- Defaults are **user-editable** in a size-settings panel.
- Placed objects must reference their `Size` key rather than copy dimensions, so editing a size **immediately updates all already-placed objects and all future ones**.
- **`ultraLarge` warning:** `ultraLarge` is meant for sitting areas. Show a visible warning whenever `ultraLarge` is used for anything other than a sitting area.

### R5. Modes
- Two modes, switchable from a top-level toggle:
  - **Edit Layout mode**: the user can edit the layout only. No simulation controls.
  - **Simulate mode**: the user can run the simulation (start / pause / reset via the backend adapter). The layout is **not editable** here.
- In Simulate mode, include a **dropdown listing saved layout names** so the user can switch layouts.

### R6. Movement zones: "Path" and "Open Area"
- Two zone types for walkable space, drawn in Edit mode by **press-hold-and-drag** on the floor.
- When the user leaves Edit mode, every **empty/unassigned** area is automatically filled as **Open Area**.
- Zones must be visually distinct (different colour or texture, plus a legend).

### R7. Zone semantics
- **Path**: one-dimensional movement, **forward and backward only**. Draw it as a line or strip and show direction arrows.
- **Open Area**: 2D space where movement is allowed **in any direction**.
- The frontend only **stores and passes** this data to the backend. It does not enforce movement rules.

## Assumptions (apply these unless told otherwise, and list them in your final report)
- "Sitting area" is not in `BuildingType`, so treat it as a frontend-only preset or label that maps to `HeaterTent` with `Size::ultraLarge`. It is the only combination that does **not** trigger the warning.
- "Leaving Edit mode" is the moment the auto-fill of Open Area runs, because that is the only point where the layout is finalised. (The original brief said "switched out of the simulation mode"; treat that as a likely typo.)
- Placement snaps to a grid and prevents overlaps between placed objects.

## Quality Bar
- Keep components small and typed; follow the existing code style.
- No backend edits, no simulation logic, no unrelated refactors.
- Keep your own output concise. No long explanations, just the work and the final report.

## Acceptance Checklist
- [ ] Presets show dimensions and include both rectangular and square layouts
- [ ] Custom layout asks for dimensions (m/ft) or a default before the editor opens
- [ ] Drag-and-drop from the palette works for all three building types and all four sizes
- [ ] Editing a size default updates existing and new objects
- [ ] `ultraLarge` shows a warning unless it is a sitting area
- [ ] Edit and Simulate modes behave as specified; the layout dropdown appears in Simulate mode
- [ ] Path and Open Area can be drawn by hold-and-drag; unassigned space becomes Open Area on leaving Edit mode
- [ ] No backend file changed