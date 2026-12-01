# SchemaSync — Local-First Multiplayer Database Schema Designer

**SchemaSync** is a real-time, offline-capable collaborative database schema designer. Teams can visually model PostgreSQL tables and foreign-key relationships together with live cursors, continue editing completely offline with automatic conflict-free merging (CRDTs), and export validated **PostgreSQL DDL** and **TypeScript interfaces** on the fly.

---

## Key Features
- **Local-First & Offline-Capable:** Every edit is persisted immediately to browser **IndexedDB** via **Yjs CRDTs**—zero loading spinners and full offline editing with automatic conflict-free merging on reconnect.
- **Real-Time Multiplayer & Presence:** Sub-millisecond binary WebSocket broadcasting via a custom **Go** sync server, with live teammate cursors and collaborative per-user Undo/Redo (`Y.UndoManager`).
- **Horizontally Scalable Backend:** Multiple Go sync server instances stay synchronized across rooms via **Redis Pub/Sub** (`PSubscribe`), backed by asynchronous **PostgreSQL `BYTEA`** persistence for cold-room hydration.
- **Live Code Generation:** Pure, unit-tested code generators exporting deterministic **PostgreSQL DDL** (`CREATE TABLE`, composite PKs, deferred `ALTER TABLE ... FOREIGN KEY` constraints) and **TypeScript interfaces**.
- **Production Observability:** Lock-free Prometheus `/metrics` endpoint (`sync/atomic`), `/health` dependency checks, graceful `SIGTERM` shutdown, and GitHub Actions CI.

---

## Architecture

```mermaid
flowchart LR
    A["Browser A\n(Next.js + React Flow + Yjs + IndexedDB)"] <-->|Binary WebSockets| S1["Go Sync Server #1\n(Goroutine Hub + /metrics)"]
    B["Browser B\n(Next.js + React Flow + Yjs + IndexedDB)"] <-->|Binary WebSockets| S2["Go Sync Server #2\n(Goroutine Hub + /metrics)"]
    S1 <-->|"Redis Pub/Sub\n(schemasync:room:*)"| R[(Redis)]
    S2 <-->|"Redis Pub/Sub\n(schemasync:room:*)"| R
    S1 -->|Async BYTEA Writes| PG[(PostgreSQL)]
    S2 -->|Cold-Room Hydration| PG
```

---

## Load Test Benchmarks
Measured with the custom Go load tester ([cmd/loadtest/main.go](apps/sync-server/cmd/loadtest/main.go)) running 100 concurrent WebSocket clients in a full-mesh broadcast room (20 messages/client → 198,000 total deliveries):

| Metric | Result |
| :--- | :--- |
| **Concurrent Clients** | 100 (0 connection errors) |
| **Messages Delivered** | 198,000 / 198,000 (100% delivery) |
| **Broadcast Throughput** | **204,272 msg/sec** |
| **p50 Latency** | 90.85 ms |
| **p95 Latency** | 290.35 ms |
| **p99 Latency** | 390.36 ms |

---

## Engineering Trade-offs
1. **Why Yjs CRDTs over Operational Transformation (OT)?**  
   CRDTs allow clients to edit completely offline without a central coordinator and mathematically guarantee convergence when reconnecting.
2. **Why a 1-Byte Binary Framing Protocol (`0x01` Doc Update, `0x02` Awareness)?**  
   The Go server treats CRDT payloads as opaque `[]byte` slices—avoiding JSON serialization overhead and keeping fan-out blazingly fast.
3. **Why Async PostgreSQL Writes?**  
   WebSocket broadcasts happen in-memory first (<1ms) while `BYTEA` persistence runs asynchronously in a bounded goroutine, preventing database I/O from stalling live collaboration.
4. **Why Redis `PSubscribe` with Server-ID Tagging?**  
   One pattern subscription (`schemasync:room:*`) bridges unlimited rooms across Go nodes, while a 1-byte length-prefixed `serverID` header prevents echo loops.

---

## Quick Start (Local Development)

### 1. Start PostgreSQL & Redis
```bash
docker compose up -d
```

### 2. Run the Go Sync Server
```bash
cd apps/sync-server
go run .
# Health:  http://localhost:8081/health
# Metrics: http://localhost:8081/metrics
```

### 3. Run the Next.js Frontend
```bash
cd apps/web
npm install
npm run dev
# Open http://localhost:3000/board/team-alpha in two windows!
```

### 4. Test Multi-Server Horizontal Scaling Locally
```bash
# Terminal 1 (Server #1 on :8081)
cd apps/sync-server && go run .

# Terminal 2 (Server #2 on :8082)
cd apps/sync-server && PORT=8082 go run .
```
Open `http://localhost:3000/board/scale-test` in Window A and `http://localhost:3000/board/scale-test?ws=ws://localhost:8082` in Window B—edits and cursors sync live across both Go nodes via Redis Pub/Sub.

---

## Tech Stack
- **Frontend:** Next.js, TypeScript, Tailwind CSS, React Flow (`@xyflow/react`), Vitest
- **Local-First / CRDT:** Yjs (`yjs`), `y-indexeddb`
- **Backend:** Go, `gorilla/websocket`, `pgxpool`, `go-redis`
- **Infrastructure & CI:** PostgreSQL 16, Redis 7, Docker Compose, GitHub Actions
