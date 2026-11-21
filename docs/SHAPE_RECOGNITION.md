# Shape Recognition & Connector Snapping (`src/domain/`)

Sketch2Flow performs all freehand stroke recognition deterministically in pure TypeScript (`src/domain/geometry.ts` and `src/domain/recognition.ts`) with **zero AI model latency** per stroke.

---

## 1. Recognition Pipeline

```mermaid
flowchart TD
    A[Pointer Events - Raw Stroke] --> B{Tool Mode?}
    B -- Pen / ink --> C[ADD_INK - Preserve Freehand Ink]
    B -- Smart Pen / pen --> D[Spatial Stroke Grouping]
    D --> E{Single Closed Non-Cap Stroke >= 0.72?}
    E -- Yes --> F[Auto-Finalize Shape]
    E -- No --> G[Wait 850ms Idle or Distant Stroke Split]
    G --> H[Resample, Smooth, Convex Hull, RDP Corners]
    H --> I{Score Candidates}
    I -- Multi/Single Database >= 0.68/0.64 --> J[Database Cylinder]
    I -- Arrow >= 0.68 --> K[Connector + 64px Snap & 135px Ray-Cast]
    I -- Shape >= Confidence Threshold --> L[Clean ShapeNode]
    I -- Ambiguous / Small --> M{Completes Existing Cap?}
    M -- Yes --> N[Upgrade Existing Oval/Circle to Database]
    M -- No --> O[Preserve Raw InkNode]
```

---

## 2. Supported Symbols

| Kind | Category | Notes |
| --- | --- | --- |
| `rectangle` | Shape | Includes squares; 4-corner RDP / aspect fit |
| `circle` | Shape | Low radial variance with near-1:1 aspect ratio |
| `ellipse` | Shape | Low radial variance with elongated aspect ratio |
| `terminator` | Shape | Rounded capsule/pill shape |
| `diamond` | Shape | 4-vertex rotated rhombus; distinguished from parallelogram |
| `parallelogram` | Shape | Slanted 4-vertex quadrilateral |
| `triangle` | Shape | 3-vertex closed polygon (separated from open arrow heads) |
| `database` | Shape | Single-stroke cylinder OR multi-stroke oval cap + U-body (including split-time completion via `isCylinderBodyForCap`) |
| `connector` (`none`, `single`, `double`) | Connector | Line, single-headed arrow, or double-headed arrow (1–3+ strokes) |
| `ink` | Fallback | Preserved unchanged when ambiguous or drawn with regular **Pen** |

---

## 3. Key Bug Fixes in Geometry & Recognition

1. **Single-Shot & Split Database Cylinders**:
   - Early flat/medium oval caps (`aspect >= 1.35 && height <= 85`) hold auto-finalization in `canAutoFinalizeSingleStroke` so a user drawing the top lid followed by the U-body gets grouped together.
   - Even if the top oval finalized earlier, drawing the U-body underneath triggers `isCylinderBodyForCap` inside `COMMIT_RECOGNITION` to upgrade the existing cap into a `database` cylinder.
   - `scoreSingleStrokeDatabase` detects a closed top ellipse loop plus descending vertical cylinder walls drawn in a single stroke.
2. **Arrow vs Closed Polygon Separation**:
   - Wide or sketchy arrows no longer collapse into rectangles/diamonds: multi-stroke arrow detection (`tryRecognizeMultiStrokeArrow`) checks shaft linearity + V-shaped arrowhead strokes against closed-contour stitching (`closureRatio < 0.22`).
3. **Long-Range Connector Snapping (`snapConnectorEndpoints`)**:
   - Searches within `64px` of shape boundaries; resolves same-shape collisions when both ends start inside/near one shape; casts forward/backward rays up to `135px` (with `20px` corridor via `findShapeAlongRay`); and anchors two distinct connected shapes cleanly edge-to-edge (`computeConnectorAnchors`).
4. **Two-Step Undo Safety**:
   - Every recognized shape or connector pushes two history snapshots (`Draw stroke` → `Recognize ...`), so pressing Undo once restores the user's raw hand-drawn ink, and pressing Undo again removes the stroke.
