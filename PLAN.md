# Sprite Animator — Production Architecture Plan

> Self-hosted, production-ready 2D sprite rigging & animation tool.
> Covers tech stack decisions with comparisons, pipeline architecture
> (manual step-by-step + automatic), hybrid ML, multi-engine export,
> deployment, and a phased implementation roadmap.

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Current State & Gap Analysis](#2-current-state--gap-analysis)
3. [Target Architecture Overview](#3-target-architecture-overview)
4. [Technology Decisions — What, Why, and Alternatives](#4-technology-decisions--what-why-and-alternatives)
   - 4.1 [Backend Language](#41-backend-language)
   - 4.2 [Database](#42-database)
   - 4.3 [ML Runtime](#43-ml-runtime)
   - 4.4 [Background Removal Model](#44-background-removal-model)
   - 4.5 [Pose Detection Model](#45-pose-detection-model)
   - 4.6 [ORM & Migrations](#46-orm--migrations)
   - 4.7 [Frontend State Management](#47-frontend-state-management)
   - 4.8 [Rendering Engine](#48-rendering-engine)
   - 4.9 [File Storage](#49-file-storage)
   - 4.10 [Task Queue / Background Jobs](#410-task-queue--background-jobs)
   - 4.11 [API Protocol](#411-api-protocol)
   - 4.12 [Export Formats](#412-export-formats)
5. [ML Pipeline — Hybrid Design](#5-ml-pipeline--hybrid-design)
6. [Backend Design](#6-backend-design)
7. [Frontend Redesign](#7-frontend-redesign)
8. [Pipeline Modes — Manual + Automatic](#8-pipeline-modes--manual--automatic)
9. [Export System — Multi-Engine](#9-export-system--multi-engine)
10. [Deployment — Self-Hosted](#10-deployment--self-hosted)
11. [Testing Strategy](#11-testing-strategy)
12. [Migration Path from Current Codebase](#12-migration-path-from-current-codebase)
13. [Implementation Roadmap](#13-implementation-roadmap)
14. [Risk Register](#14-risk-register)
15. [Appendix — Full Comparison Tables](#15-appendix--full-comparison-tables)

---

## 1. Executive Summary

**Goal**: Transform Sprite Animator from a frontend-only prototype into a self-hosted, production-ready application that anyone can run with `docker compose up` or a native install, with:

- **Hybrid ML**: Server-side inference (GPU-accelerated, consistent results) as primary; browser-side TF.js as automatic fallback
- **Dual pipeline modes**: Step-by-step manual (review/edit each stage) AND one-click automatic
- **Multi-engine export**: Unity, Godot, Phaser, Generic PNG+JSON, GIF, individual frames
- **Persistence**: Projects saved to disk, resumable across sessions
- **Zero-config SQLite** with PostgreSQL upgrade path
- **Auto-detect GPU** at startup (CUDA / DirectML / MPS / CPU)

**Scope**: Single-user personal tool. No multi-tenant auth, no real-time collaboration, no SaaS billing.

---

## 2. Current State & Gap Analysis

| Area | Current | Gap |
|------|---------|-----|
| Backend | None — all logic in browser | No persistence, no server-side ML, no project save/load |
| Database | None (state lost on refresh) | Projects, settings, export history not persisted |
| ML Pipeline | Browser-only TF.js (MoveNet + SelfieSegmentation) | Results vary by device; no GPU acceleration on server; model load adds latency on first use |
| State Management | useReducer with 16 action types | Verbose, no devtools, no TypeScript, hard to debug |
| TypeScript | None — plain JS | No type safety; magic number joint indices (0–16); refactoring is risky |
| Export | PNG + JSON + Rig JSON only | No Unity/Godot/Phaser/GIF/frame export |
| Pipeline Mode | Automatic only (upload → auto-process all) | No step-by-step manual mode; user can't review between stages |
| Testing | Zero test files | No unit, integration, or E2E tests |
| Deployment | `npm run dev` only | No Docker, no production build pipeline, no config management |
| Undo/Redo | None | Joint edits are irreversible (only full reset) |
| Error Handling | console.error + status text | No Error Boundaries, no structured logging, no crash recovery |
| Canvas Rendering | Triangle-by-triangle Canvas 2D | Slow for complex meshes; no WebGL path |
| Animation Editor | 7 pre-built clips only | No custom keyframe editor, no timeline UI |
| T-pose Validation | Yes (arm/leg angle checks) | No A-pose or other starting pose support |

---

## 3. Target Architecture Overview

```
┌──────────────────────────────────────────────────────────────┐
│                        BROWSER (Frontend)                     │
│  ┌─────────┐  ┌──────────────┐  ┌──────────────────────────┐ │
│  │ React +  │  │  Zustand     │  │  Client-side Engine      │ │
│  │TypeScript│  │  Store       │  │  (skeleton, mesh,         │ │
│  │  + Vite  │  │  (state)    │  │   animator, renderer,    │ │
│  └────┬─────┘  └──────┬──────┘  │   browser-ML fallback)   │ │
│       │               │         └──────────┬───────────────┘ │
│       └───────────────┼────────────────────┘                 │
│                       │ HTTP + SSE                            │
└───────────────────────┼──────────────────────────────────────┘
                        │
┌───────────────────────┼──────────────────────────────────────┐
│                    SERVER (Backend)                           │
│  ┌────────────┐  ┌────┴─────┐  ┌──────────┐  ┌────────────┐ │
│  │  FastAPI   │  │  ML      │  │  SQLite   │  │  Export    │ │
│  │  REST API  │  │  Worker  │  │  + SQLAlch │  │  Generator│ │
│  │  + SSE     │  │  (ONNX   │  │  + Alembic│  │  (server-  │ │
│  │            │  │   Runtime│  │           │  │   side)    │ │
│  └─────┬──────┘  └────┬─────┘  └─────┬─────┘  └─────┬──────┘ │
│        │              │              │              │         │
│  ┌─────┴──────────────┴──────────────┴──────────────┴──────┐ │
│  │              File Storage (local filesystem)             │ │
│  │   uploads/ | exports/ | models/ | thumbnails/           │ │
│  └────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────┘
```

### Key Design Principles

1. **Engine stays in browser** — skeleton, mesh, animator, renderer remain client-side for interactive editing (sub-frame response)
2. **ML moves to server** — consistent results, GPU acceleration, no browser model download
3. **Browser ML = fallback** — auto-detected when server unreachable or for offline mode
4. **Database = SQLite** — zero-config, single file, ACID, trivial backup
5. **Pipeline = state machine** — each step has input/processing/output/review, works for both manual and auto modes
6. **Export = server-generated** — large sprite sheets, multi-engine formats, ZIP archives

---

## 4. Technology Decisions — What, Why, and Alternatives

### 4.1 Backend Language

| Option | ML Ecosystem | API Quality | Performance | Install Size | Our Pick |
|--------|-------------|-------------|-------------|-------------|----------|
| **Python 3.12** | ★★★★★ PyTorch, ONNX, REMBG native | ★★★★★ FastAPI (async, auto-docs, Pydantic) | ★★★ Sufficient for single-user | ~200MB with ML libs | **YES** |
| Node.js | ★★ Poor (no native ML; need Python bridges) | ★★★★ Express/Fastify | ★★★★ | ~100MB | No — would need Python subprocess for ML anyway |
| Go | ★ None | ★★★★ Gin/Fiber | ★★★★★ | ~20MB binary | No — no ML ecosystem; would need Python sidecar |
| Rust | ★ None (tract, candle immature) | ★★★★ Actix/Axum | ★★★★★ | ~15MB binary | No — ML libs not production-ready; extreme learning curve |

**Why Python**: The ML pipeline is the most complex server component. Every alternative requires Python somewhere (as subprocess, sidecar, or gRPC service), adding latency and deployment complexity. With Python as the sole backend language, we get:
- Direct ONNX Runtime / PyTorch / REMBG integration (no IPC)
- FastAPI async for I/O-bound API calls
- Single runtime to deploy and debug
- Python 3.12 has significant free-threading improvements and performance gains over 3.10

**Why FastAPI specifically**: Auto-generated OpenAPI docs, Pydantic v2 validation (Rust-backed, 5-50x faster than v1), native async/await, dependency injection, SSE support. Production-proven (used by Uber, Microsoft, Netflix).

### 4.2 Database

| Option | Setup Complexity | Read Speed (single user) | Write Speed | Backup | Concurrency | Our Pick |
|--------|----------------|--------------------------|-------------|--------|-------------|----------|
| **SQLite** | Zero (file-based) | ★★★★★ Direct I/O | ★★★★ WAL mode | Copy file | ★★★ Single writer | **YES** |
| PostgreSQL | Install + configure + user + password | ★★★ Network roundtrip | ★★★★★ | pg_dump | ★★★★★ | No — overkill for single user |
| MongoDB | Install + configure | ★★★ Network roundtrip | ★★★★ | mongodump | ★★★★ | No — schemaless doesn't help our structured data |
| DuckDB | Zero (file-based) | ★★★★★ Analytical | ★★★ OLAP | Copy file | ★★ | No — analytics DB, not OLTP |

**Why SQLite**: For a self-hosted single-user tool, SQLite is objectively the best choice:
- **Zero configuration**: No daemon, no port, no user management, no connection pooling
- **Fastest reads**: Direct filesystem I/O, no network stack
- **ACID compliant**: Crashes won't corrupt data
- **Trivial backup**: `cp data/sprite-animator.db data/backup/`
- **WAL mode**: Enables concurrent reads during writes
- **SQLAlchemy ORM**: Makes it a one-line config change to swap to PostgreSQL if someone wants multi-user later

**Configuration**: `PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;`

### 4.3 ML Runtime

| Option | CPU Speed | GPU Support | Model Compatibility | Install Size | Auto-Detect | Our Pick |
|--------|----------|-------------|-------------------|-------------|-------------|----------|
| **ONNX Runtime** | ★★★★ Quantized + graph opts | ★★★★★ CUDA/DirectML/MPS/CoreML | ★★★★★ Universal (any framework → ONNX) | ~30MB | ✅ Built-in provider selection | **YES (primary)** |
| PyTorch | ★★★ | ★★★★★ CUDA/MPS | ★★★★ PyTorch only | ~800MB | ❌ Manual CUDA install | YES (secondary — needed for REMBG) |
| TensorFlow | ★★★ | ★★★★ CUDA | ★★★★ TF/Keras only | ~500MB | ❌ | No — declining ecosystem, large install |
| OpenVINO | ★★★★★ Intel-optimized | ★★★ Intel GPU only | ★★ Limited | ~200MB | ❌ Intel-specific | No — hardware-limited |
| TensorRT | ★★★★★ NVIDIA-optimized | ★★★★★ CUDA only | ★★ ONNX subset | ~500MB | ❌ | No — NVIDIA-only, complex setup |

**Why ONNX Runtime (primary)**:
- **Universal model format**: MoveNet (TF → ONNX), U2-Net (PyTorch → ONNX), any future model
- **Auto GPU detection**: `ort.get_available_providers()` returns `[CUDAExecutionProvider, CPUExecutionProvider]` — one call handles it
- **DirectML on Windows**: Works with any GPU (NVIDIA, AMD, Intel) on Windows — critical for self-hosted desktop users
- **Quantization**: INT8/UINT8 quantized models reduce CPU inference 2-4x with <1% accuracy loss
- **Small footprint**: ~30MB vs PyTorch's ~800MB

**Why PyTorch (secondary)**: REMBG's U2-Net model uses PyTorch natively. Converting to ONNX is possible but loses some preprocessing pipeline. We'll use PyTorch for REMBG, ONNX Runtime for MoveNet and future models. Both can coexist.

**GPU Auto-Detection Strategy**:
```
1. Check ONNX Runtime providers → CUDAExecutionProvider? → use GPU
2. Check ONNX Runtime providers → DmlExecutionProvider? → use DirectML (Windows)
3. Check torch.cuda.is_available() → PyTorch CUDA for REMBG
4. Fallback → CPUExecutionProvider + PyTorch CPU
5. Log detected configuration at startup
```

### 4.4 Background Removal Model

| Option | Edge Quality | Speed (GPU) | Speed (CPU) | Install Size | Character Quality | Our Pick |
|--------|-------------|-------------|-------------|-------------|-------------------|----------|
| **REMBG (U2-Net)** | ★★★★★ Matte-level edges | ★★★★ ~0.5s/image | ★★★ ~3s/image | ~180MB (model) | ★★★★★ Best for characters | **YES (server primary)** |
| MediaPipe SelfieSeg | ★★★ OK for quick cut | ★★★★★ ~50ms | ★★★★ ~200ms | ~30MB (TF.js) | ★★★★ Good for people | **YES (browser fallback)** |
| BRIA-RMBG-2.0 | ★★★★ Very good | ★★ ~1s | ★ ~8s | ~1.5GB | ★★★★ Commercial-grade | No — too heavy for self-hosted |
| OpenCV GrabCut | ★★ Rough edges | ★★★★★ ~10ms | ★★★★★ ~10ms | 0 (OpenCV) | ★★ Manual iteration needed | No — not automatic enough |
| BackgroundMatting v2 | ★★★★★ Best | ★★ ~2s | ★ ~15s | ~500MB | ★★★★★ Hair-level | No — requires trimap input (not automatic) |
| Segment Anything (SAM) | ★★★★★ Excellent | ★★ ~1.5s | ★ ~10s | ~2.5GB | ★★★★★ Universal | No — 2.5GB model, overkill for character sprites |

**Why REMBG (server) + MediaPipe (browser fallback)**:

REMBG uses U2-Net (a salient object detection model) which produces matte-quality alpha edges — exactly what character sprites need for clean edges in game engines. It handles:
- Semi-transparent hair/fur
- Fine limb edges
- Weapon/prop edges
- Various art styles (pixel art, hand-drawn, 3D renders)

MediaPipe SelfieSegmentation is the browser fallback because it's already implemented and working. It's faster but produces rougher edges — acceptable for preview but not final export.

**Architecture**: Server provides REMBG via `/api/ml/remove-background` endpoint. Frontend tries server first, falls back to browser TF.js if server is unavailable or returns an error. Results are visually tagged so user knows which was used.

### 4.5 Pose Detection Model

| Option | Accuracy | Speed (GPU) | Speed (CPU) | Joints | ONNX Available | T-pose Support | Our Pick |
|--------|----------|-------------|-------------|--------|---------------|---------------|----------|
| **MoveNet Lightning** | ★★★★ Good | ★★★★★ ~5ms | ★★★★ ~30ms | 17 | ✅ Official | ✅ Designed for | **YES** |
| MoveNet Thunder | ★★★★★ Very good | ★★★★ ~15ms | ★★★ ~80ms | 17 | ✅ Official | ✅ | No — Lightning sufficient for T-pose |
| YOLOv8-Pose | ★★★★★ State-of-art | ★★★ ~40ms | ★★ ~300ms | 17 | ✅ Ultralytics | ✅ | No — 10x heavier, overkill for single-person T-pose |
| MediaPipe Pose | ★★★★ Good | ★★★★★ ~10ms | ★★★★★ ~10ms | 33 | ❌ (C++ only) | Partial | No — 33 joints needs complex mapping; no ONNX |
| OpenPose | ★★★★★ Research-grade | ★ ~500ms | ★ ~3s | 25 | ✅ Community | ✅ | No — extremely heavy; research use |
| HRNet-W48 | ★★★★★ Best accuracy | ★★ ~100ms | ★ ~1s | 17 | ✅ | ✅ | No — Lightning is 10x faster with acceptable accuracy |

**Why MoveNet Lightning**: 
- Same model as current TF.js implementation → **consistent results** between server and browser paths
- ONNX export available from TensorFlow model zoo
- 17 joints directly maps to our skeleton schema (no remapping needed)
- Lightning variant is fastest and T-pose detection (a controlled, predictable pose) doesn't need Thunder's extra accuracy
- Quantized ONNX (INT8) runs in ~15ms on CPU — real-time capable

**Browser fallback**: Current TF.js MoveNet implementation stays as-is. Same model, same keypoints, so switching between server/browser is seamless.

### 4.6 ORM & Migrations

| Option | Async Support | SQLite | PostgreSQL Swap | Type Safety | Migrations | Our Pick |
|--------|-------------|--------|-----------------|-------------|-----------|----------|
| **SQLAlchemy 2.0 + Alembic** | ✅ Native async | ✅ | ✅ One-line change | ✅ (mypy) | ✅ Alembic | **YES** |
| SQLModel | ✅ | ✅ | ✅ | ★★★★★ (Pydantic models = DB models) | ✅ Alembic | No — too new, edge cases with relationships |
| Tortoise ORM | ✅ | ✅ | ✅ | ✅ | ✅ Aerich | No — less mature, smaller community |
| Peewee | ❌ Sync only | ✅ | ✅ | ❌ | ✅ Built-in | No — no async (FastAPI needs async) |
| Prisma (Python) | ✅ | ✅ | ✅ | ✅ | ✅ | No — Node-native, Python client is immature |

**Why SQLAlchemy 2.0 + Alembic**: Industry standard. Async support is native in v2. SQLAlchemy makes the SQLite→PostgreSQL swap a one-line connection string change. Alembic handles schema migrations properly. 15+ years of maturity.

### 4.7 Frontend State Management

| Option | Bundle Size | TypeScript | DevTools | Boilerplate | Our Pick |
|--------|------------|-----------|---------|------------|----------|
| **Zustand** | 1.1KB | ✅ First-class | ✅ Redux DevTools compat | ★★★★★ Minimal | **YES** |
| Redux Toolkit | 11KB | ✅ | ★★★★★ Best devtools | ★★★ Medium | No — overkill for our state complexity |
| Jotai | 2KB | ✅ | ✅ | ★★★★ | No — atomic model doesn't fit our monolithic pipeline state |
| Valtio | 3KB | ✅ | ✅ | ★★★★ | No — proxy-based, less predictable re-renders |
| useReducer (current) | 0KB | ❌ | ❌ | ★★ Very verbose | No — 16 action types, unmanageable |

**Why Zustand**: Our state is a single pipeline (upload → BG remove → pose → rig → animate → export). This is best modeled as one store with computed slices, not Redux's action/reducer boilerplate or Jotai's atomic atoms. Zustand:
- No providers needed (use outside React for engine code)
- Redux DevTools compatible (time-travel debugging)
- Middleware for persistence (save to localStorage as backup)
- ~1KB vs Redux's ~11KB

### 4.8 Rendering Engine

| Option | Performance | Mesh Deformation | Setup Complexity | Browser Support | Our Pick |
|--------|-----------|-----------------|-----------------|----------------|----------|
| **Canvas 2D (current, optimized)** | ★★★ Sufficient | ✅ Triangle-by-triangle | ★★★★★ Already works | ★★★★★ 100% | **YES (Phase 1)** |
| WebGL 2 | ★★★★★ 60fps guaranteed | ✅ GPU mesh deformation | ★★ Shader authoring | ★★★★ 97% | **YES (Phase 2)** — GPU skinning path |
| PixiJS v8 | ★★★★ WebGL + Canvas fallback | ✅ Mesh sprites | ★★★ Medium | ★★★★★ | No — adds 250KB dependency for what we can do natively |
| Three.js | ★★★★★ | ✅ SkinnedMesh | ★ Medium | ★★★★ | No — 3D library for 2D work is overkill; 600KB |
| Konva.js | ★★★ Canvas 2D wrapper | ✅ | ★★★★ Easy | ★★★★★ | No — no mesh deformation support |

**Why Canvas 2D first, then WebGL 2**: Current Canvas 2D rendering works. The bottleneck is triangle-by-triangle `drawImage` calls, not the math. Phase 1: optimize by batching same-image triangles into clip regions. Phase 2: add WebGL 2 renderer for GPU-accelerated LBS skinning (one draw call for entire mesh via vertex shader weights).

### 4.9 File Storage

| Option | Setup | Speed | Backup | Cloud Migration | Our Pick |
|--------|-------|-------|--------|----------------|----------|
| **Local Filesystem** | Zero | ★★★★★ Direct I/O | Copy directory | Write S3 adapter later | **YES** |
| MinIO (S3-compatible) | Docker container | ★★★ Network | mc mirror | ★★★★★ Native S3 API | No — adds a container for single-user |
| S3 Direct | AWS account | ★★ Network + auth | Built-in | N/A | No — requires cloud account; not self-hosted |

**Why Local Filesystem**: For a self-hosted single-user tool, local disk is fastest and simplest. Directory structure:

```
data/
├── sprite-animator.db        # SQLite database
├── uploads/
│   └── {project_id}/
│       ├── original.png      # Raw upload
│       ├── clean.png         # BG-removed
│       └── thumbnail.jpg     # 256px preview
├── exports/
│   └── {project_id}/
│       ├── idle_spritesheet.png
│       ├── idle_spritesheet.json
│       ├── idle_unity.zip
│       └── idle_godot.zip
└── models/                   # ONNX model cache
    ├── movenet_lightning.onnx
    ├── movenet_lightning_quant.onnx
    └── u2net.onnx
```

### 4.10 Task Queue / Background Jobs

| Option | Setup | Persistence | Monitoring | Our Pick |
|--------|-------|------------|-----------|----------|
| **FastAPI BackgroundTasks** | Zero (built-in) | ❌ Lost on restart | ❌ | **YES (Phase 1)** |
| Celery + Redis | Install Redis + broker | ✅ | ✅ Flower | No — Redis is another container for single-user |
| ARQ (async Redis) | Install Redis | ✅ | ❌ | No — same Redis dependency |
| Dramatiq + RabbitMQ | Install RabbitMQ | ✅ | ✅ | No — overkill |
| Huey + SQLite | Zero | ✅ SQLite-backed | ✅ | **YES (Phase 2)** — if we need persistent task queue |

**Why FastAPI BackgroundTasks first**: Our ML tasks take 0.5–3 seconds. For single-user, in-process background tasks are sufficient. If we later need persistence (resume after crash), Huey uses SQLite as its backend — no extra infrastructure.

### 4.11 API Protocol

| Option | Bidirectional | Browser Support | Complexity | Our Pick |
|--------|-------------|----------------|-----------|----------|
| **REST + SSE** | ✅ (SSE for server→client) | ★★★★★ Native | ★★★★ Simple | **YES** |
| REST + WebSocket | ✅ | ★★★★ | ★★★ Medium | No — WebSocket for progress is overkill |
| GraphQL + Subscription | ✅ | ★★★★ | ★★ Complex | No — adds complexity, no query flexibility benefit |
| tRPC | ✅ | ★★★★ | ★★★ Medium | No — TypeScript-only backend; we use Python |

**Why REST + SSE**: REST for all CRUD and ML endpoints. SSE (Server-Sent Events) for real-time progress updates during ML processing. SSE is simpler than WebSocket (unidirectional, auto-reconnect, HTTP/2 multiplexing). Perfect for progress bars and status messages.

### 4.12 Export Formats

| Format | Priority | Engine | Complexity | Details |
|--------|----------|--------|-----------|---------|
| PNG + JSON (current) | P0 | Generic | Low | Already implemented; universal fallback |
| Unity SpriteData | P0 | Unity | Medium | .meta file, tag names, pivot, pixels-to-units |
| Godot SpriteFrames | P0 | Godot | Medium | .tres resource file, AnimatedSprite2D scene |
| Phaser Atlas JSON | P1 | Phaser | Low | JSON hash/array format, frame names |
| GIF | P1 | Preview/ sharing | Low | Animated GIF for quick sharing |
| Individual Frames (ZIP) | P1 | Any | Low | PNG per frame in ZIP archive |
| Spine JSON | P2 | Spine 2D | High | .skel + .atlas format; bone hierarchy mapping |
| Aseprite | P2 | Aseprite | Medium | .ase file with tags and frames |
| WebM/MP4 Video | P2 | Video | Medium | FFMPEG required |

---

## 5. ML Pipeline — Hybrid Design

### Architecture

```
                Frontend Request
                      │
                 ┌────▼─────┐
                 │ Try Server│
                 └────┬──────┘
                      │
            ┌─────────▼──────────┐
            │ Server available?   │
            └──┬──────────────┬───┘
          YES  │              │ NO
               ▼              ▼
     ┌──────────────┐  ┌──────────────────┐
     │ Server ML    │  │ Browser ML       │
     │ (ONNX/PyTorch)│  │ (TF.js)          │
     │              │  │                  │
     │ GPU if avail │  │ WebGL compute    │
     │ REMBG +      │  │ SelfieSeg +      │
     │ MoveNet ONNX │  │ MoveNet TF.js    │
     └──────┬───────┘  └────────┬─────────┘
            │                   │
            └───────┬──────────┘
                    ▼
          Standardized Result
          (same JSON schema
           regardless of path)
```

### Unified Result Schema

Both server and browser ML paths return identical JSON so the frontend doesn't care which was used:

```typescript
// Background Removal Result
interface BGRemovalResult {
  imageData: string;        // base64 PNG
  method: 'server-rembg' | 'server-mediapipe' | 'browser-mediapipe';
  timingMs: number;
  gpuUsed: boolean;
}

// Pose Detection Result
interface PoseDetectionResult {
  joints: Array<{ x: number; y: number; confidence: number }>; // 17 joints
  method: 'server-movenet-onnx' | 'browser-movenet-tfjs';
  timingMs: number;
  gpuUsed: boolean;
  warnings: string[];
}
```

### Server ML Endpoints

```
POST /api/ml/remove-background
  Input:  multipart/form-data with image file
  Output: BGRemovalResult (JSON with base64 image)
  SSE:    progress events (0-100%)

POST /api/ml/detect-pose
  Input:  multipart/form-data with image file
  Output: PoseDetectionResult (JSON)
  SSE:    progress events (model loading, inference)

GET /api/ml/status
  Output: { available: bool, gpu: { available: bool, type: 'cuda'|'dml'|'mps'|'cpu' },
            models: { movenet: 'loaded'|'not_loaded', rembg: 'loaded'|'not_loaded' } }

POST /api/ml/process-pipeline
  Input:  multipart/form-data with image + options { steps: ['bg_removal', 'pose_detection'] }
  Output: Combined result
  SSE:    per-step progress events
```

### Startup ML Warmup

On server start, load models eagerly (not lazy on first request):

```python
@app.on_event("startup")
async def warmup_ml():
    ml_status.gpu_type = detect_gpu()       # CUDA > DirectML > MPS > CPU
    ml_status.movenet = load_movenet()      # ~2s
    ml_status.rembg = load_rembg()          # ~5s (first time; cached after)
    logger.info(f"ML ready: GPU={ml_status.gpu_type}, MoveNet=loaded, REMBG=loaded")
```

---

## 6. Backend Design

### Directory Structure

```
backend/
├── app/
│   ├── __init__.py
│   ├── main.py                 # FastAPI app, CORS, lifespan, routes
│   ├── config.py               # Settings (Pydantic BaseSettings, .env)
│   ├── database.py             # SQLite engine + session factory
│   ├── models.py               # SQLAlchemy ORM models
│   ├── schemas.py              # Pydantic request/response schemas
│   ├── api/
│   │   ├── __init__.py
│   │   ├── projects.py         # CRUD: projects, settings, history
│   │   ├── upload.py           # Image upload + validation
│   │   ├── ml.py               # ML inference endpoints
│   │   ├── export.py           # Server-side export generation
│   │   └── system.py           # Health check, ML status, config
│   ├── ml/
│   │   ├── __init__.py
│   │   ├── gpu_detect.py       # Auto-detect CUDA/DirectML/MPS/CPU
│   │   ├── pose_detector.py    # MoveNet ONNX wrapper
│   │   ├── bg_remover.py       # REMBG + MediaPipe Python wrapper
│   │   └── pipeline.py         # Orchestrator: step-by-step or auto
│   ├── exporters/
│   │   ├── __init__.py
│   │   ├── base.py             # Exporter interface
│   │   ├── spritesheet.py      # Generic PNG + JSON
│   │   ├── unity.py            # Unity .meta + .anim
│   │   ├── godot.py            # Godot .tres + .tscn
│   │   ├── phaser.py           # Phaser atlas JSON
│   │   ├── gif.py              # Animated GIF
│   │   └── frames_zip.py       # Individual frames ZIP
│   └── utils/
│       ├── __init__.py
│       ├── image.py             # Pillow helpers, resize, thumbnail
│       └── files.py             # Path management, cleanup
├── alembic/
│   ├── env.py
│   └── versions/
│       └── 001_initial.py
├── requirements.txt
├── pyproject.toml
└── README.md
```

### Database Schema

```sql
-- Projects (core entity)
CREATE TABLE projects (
    id            TEXT PRIMARY KEY,      -- UUID4
    name          TEXT NOT NULL,
    description   TEXT DEFAULT '',
    created_at    TEXT NOT NULL,           -- ISO 8601 UTC
    updated_at    TEXT NOT NULL
);

-- Images per project
CREATE TABLE project_images (
    id            TEXT PRIMARY KEY,
    project_id    TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    image_type    TEXT NOT NULL,          -- 'original', 'clean', 'thumbnail'
    file_path     TEXT NOT NULL,          -- relative to data dir
    width         INTEGER NOT NULL,
    height        INTEGER NOT NULL,
    file_size     INTEGER NOT NULL,
    created_at    TEXT NOT NULL
);

-- Joint data per project (latest state)
CREATE TABLE project_joints (
    id            TEXT PRIMARY KEY,
    project_id    TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    joints_json   TEXT NOT NULL,          -- JSON array of {x, y, confidence}
    source        TEXT NOT NULL,          -- 'ml-auto', 'ml-manual', 'default'
    created_at    TEXT NOT NULL
);

-- Joint edit history (for undo/redo)
CREATE TABLE joint_edit_history (
    id            TEXT PRIMARY KEY,
    project_id    TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    joints_json   TEXT NOT NULL,
    edit_type     TEXT NOT NULL,          -- 'move', 'reset', 'auto-detect'
    edited_joints TEXT,                  -- JSON array of changed joint indices
    created_at    TEXT NOT NULL
);

-- Animation states per project
CREATE TABLE project_animations (
    id            TEXT PRIMARY KEY,
    project_id    TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    clip_name     TEXT NOT NULL,          -- 'idle', 'walk', etc. or custom name
    is_custom     INTEGER DEFAULT 0,
    keyframes_json TEXT,                 -- null for pre-built; JSON for custom
    created_at    TEXT NOT NULL
);

-- Export history
CREATE TABLE project_exports (
    id            TEXT PRIMARY KEY,
    project_id    TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    export_format TEXT NOT NULL,          -- 'png_json', 'unity', 'godot', 'phaser', 'gif', 'frames_zip'
    clip_name     TEXT NOT NULL,
    settings_json TEXT NOT NULL,          -- export settings used
    file_path     TEXT NOT NULL,          -- relative to data dir
    file_size     INTEGER NOT NULL,
    created_at    TEXT NOT NULL
);

-- App settings (singleton)
CREATE TABLE app_settings (
    key           TEXT PRIMARY KEY,
    value_json    TEXT NOT NULL
);
```

### Key API Endpoints

```
# ── Projects ──────────────────────────────────────────────
GET    /api/projects                     # List all projects
POST   /api/projects                     # Create project
GET    /api/projects/{id}                # Get project + joints + latest animation
PUT    /api/projects/{id}                 # Update name/description
DELETE /api/projects/{id}                 # Delete project + all files

# ── Images ────────────────────────────────────────────────
POST   /api/projects/{id}/upload         # Upload image (multipart)
GET    /api/projects/{id}/image/{type}   # Get image (original/clean/thumbnail)
PUT    /api/projects/{id}/replace-image  # Replace image (re-process)

# ── ML Pipeline ───────────────────────────────────────────
POST   /api/projects/{id}/remove-bg      # Run background removal (SSE progress)
POST   /api/projects/{id}/detect-pose     # Run pose detection (SSE progress)
POST   /api/projects/{id}/auto-process    # Run full pipeline auto (SSE progress)
GET    /api/ml/status                     # ML engine status + GPU info

# ── Joints / Rigging ─────────────────────────────────────
GET    /api/projects/{id}/joints          # Get current joints
PUT    /api/projects/{id}/joints          # Save manual joint edits
POST   /api/projects/{id}/joints/undo     # Undo last joint edit
POST   /api/projects/{id}/joints/redo     # Redo last joint edit
GET    /api/projects/{id}/joints/history  # Get edit history

# ── Animations ────────────────────────────────────────────
GET    /api/projects/{id}/animations      # List animations for project
PUT    /api/projects/{id}/animations/{name}  # Save custom animation
DELETE /api/projects/{id}/animations/{name}  # Delete custom animation

# ── Export ────────────────────────────────────────────────
POST   /api/projects/{id}/export          # Generate export (format specified in body)
GET    /api/projects/{id}/exports          # List all exports
GET    /api/projects/{id}/exports/{export_id}/download  # Download export file
GET    /api/exports/{export_id}/download    # Download by export ID

# ── System ────────────────────────────────────────────────
GET    /api/health                         # Health check
GET    /api/config                         # App configuration (ML mode, GPU, etc.)
```

### Config (Pydantic BaseSettings)

```python
class Settings(BaseSettings):
    # Server
    host: str = "0.0.0.0"
    port: int = 8000
    debug: bool = False

    # Data paths
    data_dir: Path = Path("./data")
    uploads_dir: Path = Path("./data/uploads")
    exports_dir: Path = Path("./data/exports")
    models_dir: Path = Path("./data/models")

    # Database
    database_url: str = "sqlite+aiosqlite:///./data/sprite-animator.db"

    # ML
    ml_mode: Literal["auto", "server-only", "browser-only"] = "auto"
    gpu_preference: Literal["auto", "cuda", "directml", "cpu"] = "auto"

    # Limits
    max_upload_size_mb: int = 50
    max_image_dimension: int = 4096
    max_export_frames: int = 240

    # CORS
    frontend_url: str = "http://localhost:5173"

    class Config:
        env_file = ".env"
        env_prefix = "SA_"   # SA_HOST, SA_PORT, SA_ML_MODE, etc.
```

---

## 7. Frontend Redesign

### TypeScript Migration

Migrate from JavaScript to TypeScript — phased, not big-bang:

1. **Phase 1**: Add `tsconfig.json`, rename `.jsx` → `.tsx`, add `// @ts-nocheck` to existing files
2. **Phase 2**: Type the engine layer (skeleton, mesh, animator, utils) — this has the most critical types
3. **Phase 3**: Type components and hooks
4. **Phase 4**: Remove all `@ts-nocheck`, enable strict mode

### New Directory Structure

```
frontend/
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── types/
│   │   ├── engine.ts           # Joint, Bone, Pose, Clip, Mesh types
│   │   ├── api.ts              # API request/response types
│   │   ├── project.ts          # Project, Export, Animation types
│   │   └── pipeline.ts         # Pipeline state machine types
│   ├── stores/
│   │   ├── useProjectStore.ts  # Project + joints + images
│   │   ├── useAnimationStore.ts# Animation playback state
│   │   ├── usePipelineStore.ts # Pipeline stage + progress
│   │   └── useSettingsStore.ts # User preferences, ML mode
│   ├── engine/                 # Client-side engine (TypeScript)
│   │   ├── index.ts
│   │   ├── utils.ts
│   │   ├── skeleton.ts
│   │   ├── mesh.ts
│   │   ├── animator.ts
│   │   ├── animations.ts
│   │   ├── renderer.ts
│   │   ├── exporter.ts
│   │   ├── poseDetector.ts     # Browser TF.js MoveNet (fallback)
│   │   └── bgRemoval.ts        # Browser MediaPipe (fallback)
│   ├── services/
│   │   ├── api.ts              # Axios/Fetch wrapper for REST API
│   │   ├── mlService.ts        # ML inference (server-first, browser-fallback)
│   │   ├── exportService.ts    # Export generation (server or client)
│   │   └── sse.ts              # SSE client for progress events
│   ├── hooks/
│   │   ├── usePipeline.ts      # Pipeline orchestration (manual/auto)
│   │   ├── useCanvas.ts        # Canvas interactions (zoom, pan, drag)
│   │   ├── useJointEditor.ts   # Joint editing + undo/redo
│   │   └── useKeyboard.ts     # Keyboard shortcuts
│   ├── components/
│   │   ├── layout/
│   │   │   ├── Header.tsx
│   │   │   ├── Sidebar.tsx
│   │   │   └── MainCanvas.tsx
│   │   ├── pipeline/
│   │   │   ├── PipelineStepper.tsx  # Visual step indicator
│   │   │   ├── StepUpload.tsx
│   │   │   ├── StepBGRemoval.tsx
│   │   │   ├── StepPoseDetection.tsx
│   │   │   ├── StepRigging.tsx
│   │   │   ├── StepAnimation.tsx
│   │   │   └── StepExport.tsx
│   │   ├── editor/
│   │   │   ├── CanvasEditor.tsx     # Main canvas with zoom/pan
│   │   │   ├── JointHandles.tsx     # Draggable joint handles
│   │   │   ├── SkeletonOverlay.tsx  # Bone visualization
│   │   │   ├── MeshWireframe.tsx    # Mesh debug view
│   │   │   └── AnimationPreview.tsx # Live animation playback
│   │   ├── panels/
│   │   │   ├── ProjectPanel.tsx     # Project list, load, save
│   │   │   ├── RigPanel.tsx         # Joint list, coordinates
│   │   │   ├── AnimationPanel.tsx   # Clip selection, playback
│   │   │   ├── ExportPanel.tsx      # Format selection, settings
│   │   │   └── SettingsPanel.tsx    # ML mode, preferences
│   │   └── common/
│   │       ├── ProgressBar.tsx
│   │       ├── Slider.tsx
│   │       └── Toast.tsx
│   └── styles/
│       ├── globals.css
│       └── theme.css             # CSS custom properties
├── package.json
├── tsconfig.json
├── vite.config.ts
└── index.html
```

### Zustand Store Design

```typescript
// usePipelineStore.ts
interface PipelineState {
  stage: 'idle' | 'upload' | 'bg_removal' | 'pose_detection' | 'rigging' | 'animation' | 'export';
  mode: 'manual' | 'automatic';
  stepStatus: Record<PipelineStage, 'pending' | 'running' | 'complete' | 'error' | 'skipped'>;
  progress: number;              // 0-100 within current step
  statusMessage: string;
  errors: Record<PipelineStage, string | null>;
  canProceed: boolean;          // true = current step complete, can go next
  setStage: (stage: PipelineStage) => void;
  setStepStatus: (stage: PipelineStage, status: StepStatus) => void;
  reset: () => void;
}
```

### Pipeline Mode Toggle

UI shows a toggle at the top: `[Manual ○───── ● Automatic]`

- **Manual mode**: Each pipeline step shows a "Review & Next" button. User can edit joints, change BG removal settings, re-run pose detection, etc. before proceeding.
- **Automatic mode**: Upload triggers full pipeline. Each step auto-advances. User lands on the editor view when done. Can always go back to any step via the stepper.

---

## 8. Pipeline Modes — Manual + Automatic

### State Machine

```
                    ┌──────────────────────────────────────────┐
                    │                                          │
                    ▼                                          │
  ┌──────┐   ┌──────────┐   ┌───────────┐   ┌──────────┐   ┌─┴──────┐
  │ IDLE │──▶│ UPLOADED │──▶│ BG_REMOVED│──▶│ POSED    │──▶│ RIGGED │
  └──────┘   └──────────┘   └───────────┘   └──────────┘   └────────┘
                                                               │
              ┌────────────────────────────────────────────────┘
              ▼
        ┌───────────┐   ┌──────────┐
        │ ANIMATED  │──▶│ EXPORTED │
        └───────────┘   └──────────┘
```

Each state transition:
- Stores its output to the project (database + files)
- Emits SSE progress events during processing
- In **manual mode**: pauses for user review before proceeding
- In **automatic mode**: immediately proceeds to next step

### Manual Mode — Step-by-Step UI

Each step is a full-screen panel with:

```
┌─────────────────────────────────────────────────────────┐
│  Step 2 of 6: Background Removal          [Manual Mode] │
│  ┌─────────────────────────────────────────────────────┐│
│  │                                                     ││
│  │   [Original Image]        [BG Removed Preview]     ││
│  │                                                     ││
│  │   Method: ● REMBG (server) ○ MediaPipe (browser)   ││
│  │   Edge Feathering: [────●────] 3px                  ││
│  │   Threshold:        [──●──────] 0.5                  ││
│  │                                                     ││
│  │   [Re-run with different settings]                  ││
│  │                                                     ││
│  └─────────────────────────────────────────────────────┘│
│                                                         │
│  [← Back to Upload]          [Approve & Next →]        │
└─────────────────────────────────────────────────────────┘
```

### Automatic Mode — One-Click Pipeline

```
┌─────────────────────────────────────────────────────────┐
│  Processing...                             [Auto Mode]  │
│                                                         │
│  ✅ Upload image                  ─── 100%              │
│  🔄 Remove background            ─── 67%  ████░░      │
│  ⏳ Detect pose                   ─── 0%               │
│  ⏳ Build rig                    ─── 0%               │
│  ⏳ Select animation              ─── 0%               │
│  ⏳ Export                        ─── 0%               │
│                                                         │
│  [Cancel]                                               │
└─────────────────────────────────────────────────────────┘
```

### Undo/Redo for Joints

Every joint edit is recorded in `joint_edit_history` table:

```
Undo stack:  [auto-detect] → [move joint 3] → [move joint 7] → [move joint 3 again]
                              ◄── undo ──     ◄── undo ──     ◄── undo ──
Redo stack:                                                  ── redo ►──►──►──►
```

- Maximum 50 undo steps (configurable)
- "Reset to ML-detected" restores the auto-detection result
- "Reset to Default" restores proportional T-pose

---

## 9. Export System — Multi-Engine

### Architecture

```
Frontend                             Backend
────────                             ──────
[Select Format]                      [Receive Request]
[Select Animation]  ──POST /export─▶ [Generate Frames]
[Configure Settings]                 [Apply Exporter]
                                     [Create Archive]
                                     [Return Download URL]
[Download File]  ◄──GET /download─── [Serve File]
```

### Exporter Interface

```python
class BaseExporter(ABC):
    @abstractmethod
    def export(self, project, animation, frames, settings) -> ExportResult:
        """Generate export files for the given animation."""
        pass

class ExportResult:
    files: list[Path]          # Generated file paths
    format: str                 # 'unity', 'godot', etc.
    total_size: int            # Total bytes
    metadata: dict             # Format-specific metadata
```

### Unity Export

Generates a ZIP containing:

```
character/
├── character-idle-spritesheet.png
├── character-idle-spritesheet.png.meta   # Unity texture importer settings
├── character-idle-sprite.asset           # Sprite asset (multiple sprites defined)
├── character-idle-sprite.asset.meta
├── character-idle-anim.anim             # Animation clip
├── character-idle-anim.anim.meta
└── character-idle-controller.controller # Animator controller
```

Key `.meta` fields:
- `spriteMode: 2` (multiple)
- `spritePivot: {x: 0.5, y: 0.0}` (bottom-center, typical for sprites)
- `pixelsToUnit: 100`
- `filterMode: 0` (Point/No filter — critical for pixel art)

### Godot Export

Generates a ZIP containing:

```
character/
├── character-idle-spritesheet.png
├── character-idle-spritesheet.png.import
├── character-idle-spriteframes.tres     # SpriteFrames resource
├── character-animated.tscn              # AnimatedSprite2D scene
└── character-animated.tscn.remap         # Godot 4 remap
```

### GIF Export

Uses Pillow's GIF writer:
- Quantize to 256 colors per frame (or global palette)
- Frame duration from animation clip timing
- Loop flag from clip definition
- Optional: transparency preservation

### Server-Side Frame Rendering

For export, the server renders animation frames using the same engine logic (skeleton FK + mesh LBS) in Python:

```python
def render_frame(skeleton: Skeleton, pose: Pose, image: PILImage, mesh: MeshData) -> PILImage:
    """Render a single animation frame server-side."""
    # 1. Apply FK to skeleton
    posed_joints = skeleton.apply_pose(pose)
    # 2. Deform mesh (LBS)
    deformed_mesh = mesh.deform(skeleton.bind_joints, posed_joints)
    # 3. Render using Pillow (triangle-by-triangle affine transform)
    canvas = Image.new('RGBA', (frame_w, frame_h))
    for tri in deformed_mesh.visible_triangles:
        # Compute affine transform from UV to deformed position
        # Paste image region with transform
        canvas = affine_paste(canvas, image, tri)
    return canvas
```

**Alternative**: Since the frontend already renders frames beautifully, we can also offer a "client-side render" export where the browser generates frames and uploads them to the server for packaging. This avoids duplicating the renderer.

**Recommendation**: Start with client-side rendering + server-side packaging. Add Python renderer later for headless/server-only mode.

---

## 10. Deployment — Self-Hosted

### Docker Compose (Primary)

```yaml
# docker-compose.yml
version: "3.8"

services:
  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile
    ports:
      - "8000:8000"
    volumes:
      - ./data:/app/data          # Persist SQLite + uploads + exports
      - ./models:/app/models      # Model cache (avoid re-downloading)
    environment:
      - SA_DATA_DIR=/app/data
      - SA_ML_MODE=auto
      - SA_GPU_PREFERENCE=auto
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia       # Auto-attach GPU if available
              count: all
              capabilities: [gpu]
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8000/api/health"]
      interval: 30s
      timeout: 10s
      retries: 3

  frontend:
    build:
      context: ./frontend
      dockerfile: Dockerfile
    ports:
      - "3000:80"                 # Nginx serves built React app
    environment:
      - VITE_API_URL=http://backend:8000
    depends_on:
      backend:
        condition: service_healthy
```

### Dockerfile (Backend)

```dockerfile
FROM python:3.12-slim

# Install ONNX Runtime (auto-detects GPU via installed NVIDIA libs)
RUN pip install --no-cache-dir \
    fastapi==0.115.0 \
    uvicorn[standard]==0.30.0 \
    sqlalchemy[asyncio]==2.0.35 \
    aiosqlite==0.20.0 \
    alembic==1.13.0 \
    onnxruntime==1.19.0 \
    pillow==12.1.0 \
    numpy==2.4.0 \
    rembg==2.0.56 \
    python-multipart==0.0.9 \
    structlog==24.4.0

# Optional GPU support (install if NVIDIA GPU detected at runtime)
RUN pip install --no-cache-dir onnxruntime-gpu==1.19.0 || true

WORKDIR /app
COPY . .
RUN mkdir -p /app/data /app/models

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
```

### Dockerfile (Frontend)

```dockerfile
FROM node:20-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
```

### Native Install (Alternative)

```bash
# One-line installer (Linux/macOS)
curl -fsSL https://raw.githubusercontent.com/.../install.sh | bash

# Manual install
git clone https://github.com/.../sprite-animator.git
cd sprite-animator

# Backend
cd backend
python -m venv venv
source venv/bin/activate   # or venv\Scripts\activate on Windows
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000

# Frontend
cd ../frontend
npm install
npm run build              # Production build
npx serve dist -l 3000     # Or use nginx/caddy
```

### Makefile (Developer Convenience)

```makefile
.PHONY: dev backend frontend build up down test lint

dev: backend-dev frontend-dev    # Start both in dev mode

backend-dev:
	cd backend && uvicorn app.main:app --reload --port 8000

frontend-dev:
	cd frontend && npm run dev

build:
	docker compose build

up:
	docker compose up -d

down:
	docker compose down

test:
	cd backend && pytest -v
	cd frontend && npm test

lint:
	cd backend && ruff check .
	cd frontend && npm run lint

# Reset all data (dangerous!)
reset:
	rm -rf data/sprite-animator.db data/uploads/* data/exports/*

# Download ML models (run once or after reset)
download-models:
	python backend/scripts/download_models.py
```

---

## 11. Testing Strategy

### Backend Tests

| Layer | Framework | Coverage Target |
|-------|-----------|----------------|
| Unit | pytest | 80% |
| API Integration | pytest + httpx | 90% of endpoints |
| ML Model | pytest (with fixture images) | Key paths: GPU/CPU/fallback |
| Export | pytest (golden file comparison) | All 6 export formats |

```
backend/tests/
├── conftest.py              # Fixtures: test client, test images, test DB
├── test_api_projects.py     # CRUD operations
├── test_api_upload.py       # Upload validation, file size limits
├── test_api_ml.py           # ML endpoints (mocked model + real ONNX)
├── test_api_export.py       # Export generation + download
├── test_ml_pose.py          # MoveNet inference accuracy
├── test_ml_bg.py            # REMBG edge quality benchmarks
├── test_ml_gpu.py           # GPU auto-detection
├── test_export_unity.py     # Unity .meta/.anim format validation
├── test_export_godot.py     # Godot .tres/.tscn format validation
├── test_export_gif.py        # GIF frame count, loop flag
└── fixtures/
    ├── test_chars/           # 5-10 test character images (varied styles)
    ├── expected_exports/     # Golden files for comparison
    └── expected_joints/      # Expected joint positions per test image
```

### Frontend Tests

| Layer | Framework | Coverage Target |
|-------|-----------|----------------|
| Unit | Vitest | 70% of engine code |
| Component | React Testing Library | Key interactions |
| E2E | Playwright | Full pipeline (upload → export) |

### CI Pipeline (GitHub Actions)

```yaml
name: CI
on: [push, pull_request]
jobs:
  backend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: { python-version: "3.12" }
      - run: pip install -r backend/requirements.txt
      - run: cd backend && pytest -v --cov=app
      - run: cd backend && ruff check .

  frontend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: "20" }
      - run: cd frontend && npm ci
      - run: cd frontend && npm run lint
      - run: cd frontend && npm run typecheck
      - run: cd frontend && npm test

  e2e:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: docker compose -f docker-compose.test.yml up --build -d
      - run: npx playwright test
```

---

## 12. Migration Path from Current Codebase

### Phase 0: Preparation (1 day)
- Create `backend/` and `frontend/` directories within the repo
- Move current `src/` → `frontend/src/`
- Add `tsconfig.json`, configure for gradual migration
- Add backend skeleton (`main.py`, `config.py`, `database.py`)

### Phase 1: Backend Foundation (3-4 days)
- Implement FastAPI app with SQLite
- Implement project CRUD endpoints
- Implement image upload endpoint
- Implement SSE for progress events
- Add Alembic migration for initial schema

### Phase 2: ML Server-Side (3-4 days)
- Implement GPU auto-detection
- Port MoveNet to ONNX Runtime (server-side)
- Integrate REMBG for server-side BG removal
- Add `/api/ml/status`, `/api/ml/remove-bg`, `/api/ml/detect-pose`
- Download and cache ONNX model files

### Phase 3: Frontend ML Service Layer (2-3 days)
- Create `mlService.ts` — server-first, browser-fallback logic
- Create `api.ts` — Axios wrapper with error handling
- Create `sse.ts` — SSE client for progress events
- Update `useAppActions` → `usePipeline` hook with dual ML support

### Phase 4: Pipeline Modes (2-3 days)
- Implement Zustand pipeline store
- Build `PipelineStepper` component
- Build step-by-step UI panels (upload, BG, pose, rig, animate, export)
- Implement automatic mode (one-click full pipeline)
- Add pipeline toggle (manual/automatic)

### Phase 5: Export System (3-4 days)
- Implement server-side frame rendering (Pillow-based)
- Implement Unity exporter
- Implement Godot exporter
- Implement GIF exporter
- Implement individual frames ZIP
- Add Phaser atlas JSON exporter
- Add export API endpoints

### Phase 6: Undo/Redo + Persistence (2 days)
- Add joint edit history to database
- Implement undo/redo in frontend
- Implement project save/load (auto-save on changes)
- Add project list UI

### Phase 7: TypeScript Migration (3-4 days)
- Type the engine layer (skeleton, mesh, animator, utils)
- Type the API service layer
- Type components
- Enable strict mode

### Phase 8: Deployment (2 days)
- Write Dockerfiles (backend + frontend)
- Write docker-compose.yml
- Write Makefile
- Write nginx.conf
- Test full stack deployment
- Write installation documentation

### Phase 9: Testing (2-3 days)
- Write backend unit + integration tests
- Write frontend unit tests
- Write Playwright E2E tests
- Set up GitHub Actions CI

### Phase 10: Polish (2-3 days)
- Keyboard shortcuts (Ctrl+Z undo, Space play/pause, etc.)
- Error boundaries
- Loading states and skeleton screens
- Toast notifications for actions
- Accessibility basics (ARIA labels, keyboard nav)

---

## 13. Implementation Roadmap

### Sprint 1 (Week 1-2): Foundation + Backend
- [ ] Backend skeleton (FastAPI + SQLite + Alembic)
- [ ] Project CRUD API
- [ ] Image upload API
- [ ] SSE progress events
- [ ] Health check + ML status endpoints
- [ ] Dockerfile draft

### Sprint 2 (Week 3-4): ML Pipeline
- [ ] GPU auto-detection
- [ ] Server-side MoveNet (ONNX Runtime)
- [ ] Server-side REMBG (background removal)
- [ ] ML API endpoints with SSE progress
- [ ] Frontend ML service (server-first, browser-fallback)
- [ ] Model download script

### Sprint 3 (Week 5-6): Pipeline + Persistence
- [ ] Zustand stores (pipeline, project, animation, settings)
- [ ] Pipeline stepper UI (manual mode)
- [ ] Automatic pipeline mode
- [ ] Joint editing with undo/redo
- [ ] Project save/load
- [ ] Pipeline state machine

### Sprint 4 (Week 7-8): Export + Deploy
- [ ] Server-side frame rendering (Pillow)
- [ ] Generic PNG + JSON export (server-side)
- [ ] Unity exporter
- [ ] Godot exporter
- [ ] GIF exporter
- [ ] Frames ZIP exporter
- [ ] Phaser atlas exporter
- [ ] Export API endpoints + download
- [ ] Docker Compose
- [ ] Makefile
- [ ] Installation docs

### Sprint 5 (Week 9-10): Quality + TypeScript
- [ ] TypeScript migration (engine first)
- [ ] Backend tests (pytest)
- [ ] Frontend tests (Vitest + RTL)
- [ ] E2E tests (Playwright)
- [ ] GitHub Actions CI
- [ ] Error boundaries
- [ ] Keyboard shortcuts
- [ ] Accessibility pass

### Sprint 6 (Week 11-12): Polish + Release
- [ ] WebGL 2 renderer (GPU mesh deformation) — if time allows
- [ ] Custom animation editor (timeline UI) — start if time
- [ ] Performance optimization
- [ ] Documentation
- [ ] Release v1.0.0

---

## 14. Risk Register

| Risk | Impact | Probability | Mitigation |
|------|--------|-------------|------------|
| ONNX model conversion issues (MoveNet) | High — blocks server ML | Low — official ONNX export exists | Pre-test ONNX conversion; keep TF.js fallback |
| REMBG produces poor results for pixel art | Medium — edge quality | Medium — pixel art is different from photos | Add pixel-art specific BG removal (color-key based); let user choose method |
| Docker GPU passthrough fails on some systems | Medium — no GPU ML | Medium — NVIDIA driver versions vary | CPU fallback always works; document GPU setup; DirectML for Windows |
| Pillow server-side renderer doesn't match Canvas 2D output | Medium — export quality | Medium — different rendering | Use client-side rendering + server packaging as primary; Python renderer as headless option |
| SQLite concurrency issues during export | Low — single user | Low | WAL mode + busy_timeout; only one write at a time for single user |
| TypeScript migration breaks existing code | Medium — dev velocity | Low — gradual migration | Phase migration; `@ts-nocheck` safety net; type engine first |
| Large ONNX model download on first run | Low — UX delay | High — models ~50-200MB | Download at install time; cache in `data/models/`; show progress bar; bundle in Docker image |

---

## 15. Appendix — Full Comparison Tables

### A. Full Backend Language Comparison

| Factor | Python 3.12 | Node.js 20 | Go 1.22 | Rust 1.78 |
|--------|-----------|-----------|---------|----------|
| ML ecosystem | PyTorch, TF, ONNX, REMBG native | No native ML; child processes | No native ML; cgo bindings | No native ML; tract (immature) |
| API framework | FastAPI (async, auto-docs) | Express/Fastify | Gin/Fiber | Actix/Axum |
| ORM maturity | SQLAlchemy (20 years) | Prisma/TypeORM | GORM/sqlx | Diesel/SeaORM |
| Binary size | N/A (interpreted) | N/A (interpreted) | ~15MB | ~8MB |
| Memory usage | ~50-200MB | ~50-150MB | ~10-30MB | ~5-15MB |
| Cold start | ~2s | ~1s | ~10ms | ~5ms |
| Concurrent requests | 1000+ (async) | 1000+ (event loop) | 10000+ (goroutines) | 10000+ (async) |
| Learning curve | ★★★★★ Easy | ★★★★ Easy | ★★★ Moderate | ★ Very Hard |
| Hiring pool | ★★★★★ Largest | ★★★★★ Very large | ★★★ Growing | ★★ Small |
| Our recommendation | **SELECTED** | Not suitable (ML gap) | Not suitable (ML gap) | Not suitable (ML gap + curve) |

### B. Full Database Comparison for Single-User Self-Hosted

| Factor | SQLite | PostgreSQL | MongoDB |
|--------|--------|-----------|---------|
| Install complexity | Zero | apt install + createuser + createdb | apt install + mongod config |
| Disk usage | ~1MB + data | ~50MB base + data | ~100MB base + data |
| RAM usage | ~5MB | ~50MB | ~100MB |
| Process count | 0 (embedded) | 1 (postgres daemon) | 1 (mongod daemon) |
| Backup command | `cp db.file backup/` | `pg_dump > backup.sql` | `mongodump --out backup/` |
| Read speed (local) | ~100K rows/sec | ~50K rows/sec (network) | ~30K docs/sec (network) |
| Write speed (WAL) | ~10K writes/sec | ~20K writes/sec | ~15K writes/sec |
| ACID | ✅ Full | ✅ Full | ✅ Transactions (v4+) |
| Schema migration | Alembic | Alembic | Manual |
| Multi-user upgrade | Change connection string | Already multi-user | Already multi-user |
| Our recommendation | **SELECTED** | Overkill | Overkill + schemaless doesn't fit |

### C. Full ML Runtime Comparison

| Factor | ONNX Runtime | PyTorch | TensorFlow | OpenVINO | TensorRT |
|--------|-------------|---------|-----------|----------|----------|
| CPU inference speed | ★★★★ (quantized) | ★★★ | ★★★ | ★★★★★ (Intel) | N/A (GPU only) |
| GPU inference speed | ★★★★★ | ★★★★★ | ★★★★ | ★★★ (Intel GPU) | ★★★★★ (NVIDIA) |
| GPU vendor support | NVIDIA, AMD, Intel, Apple | NVIDIA, Apple | NVIDIA | Intel | NVIDIA only |
| Model format | ONNX (universal) | .pt/.pth | SavedModel/.pb | IR (OpenVINO) | ONNX subset |
| Install size | ~30MB | ~800MB | ~500MB | ~200MB | ~500MB |
| Quantization | ✅ INT8, UINT8, FP16 | ✅ (torch.quantization) | ✅ TFLite | ✅ INT8/FP16 | ✅ INT8/FP16 |
| Python API | ✅ | ✅ | ✅ | ✅ | ✅ (C++ primarily) |
| Browser equivalent | ONNX.js (WebGL) | PyTorch.js (experimental) | TF.js | N/A | N/A |
| Auto GPU detect | ✅ get_available_providers() | ❌ Manual | ❌ Manual | ❌ | ❌ |
| Cross-platform | Win/Mac/Linux/ARM | Win/Mac/Linux | Win/Mac/Linux | Win/Linux | Linux (NVIDIA) |
| Our recommendation | **PRIMARY** | Secondary (REMBG) | No | No | No |

### D. Full Export Format Comparison

| Format | Engine | File Outputs | Complexity | User Demand | Our Priority |
|--------|--------|-------------|-----------|-------------|-------------|
| PNG + JSON | Any / Generic | 1 PNG + 1 JSON | ★ Low | ★★★★★ Universal | **P0** |
| Unity SpriteData | Unity | PNG + .meta + .anim + .controller | ★★★ Medium | ★★★★★ Indie standard | **P0** |
| Godot SpriteFrames | Godot 4.x | PNG + .tres + .tscn | ★★★ Medium | ★★★★ Growing rapidly | **P0** |
| Phaser Atlas | Phaser 3 | PNG + JSON (hash or array) | ★★ Low | ★★★ Web games | **P1** |
| GIF | Preview / Sharing | 1 .gif | ★★ Low | ★★★ Quick preview | **P1** |
| Frames ZIP | Any | N × PNG in ZIP | ★ Low | ★★★ Frame-by-frame editing | **P1** |
| Spine JSON | Spine 2D | .json + .atlas | ★★★★ High | ★★★ Pro 2D animation | **P2** |
| Aseprite | Aseprite | .ase | ★★★ Medium | ★★★ Pixel art | **P2** |
| WebM / MP4 | Video | 1 video file | ★★★ Medium | ★★ Sharing | **P2** |
| TexturePacker | TexturePacker | PNG + .tps | ★★ Low | ★★ Legacy | **P3** |

### E. Full Frontend Framework Stack Comparison

| Factor | React + Vite (current) | Svelte + SvelteKit | Vue + Vite |
|--------|----------------------|-------------------|-----------|
| Current codebase | ✅ Already React | ❌ Full rewrite | ❌ Full rewrite |
| Bundle size | ~45KB React | ~2KB Svelte | ~33KB Vue |
| Canvas interop | ✅ useRef + useEffect | ✅ bind:this | ✅ ref + onMounted |
| TypeScript | ✅ | ✅ | ✅ |
| DevTools | ★★★★★ React DevTools | ★★★ Svelte DevTools | ★★★★ Vue DevTools |
| ML (TF.js) integration | ✅ Proven (current) | ✅ Works | ✅ Works |
| Community | ★★★★★ Largest | ★★★ Growing | ★★★★ Large |
| Our recommendation | **KEEP** — rewrite cost not justified | Not worth rewrite | Not worth rewrite |

---

*Document version: 1.0*
*Last updated: 2026-05-25*
*Author: Architecture Plan for Sprite Animator Production Upgrade*
