package main

import (
	"fmt"
	"net/http"
	"sync/atomic"
)

type Metrics struct {
	ActiveConnections atomic.Int64
	MessagesBroadcast atomic.Int64
	DBWrites          atomic.Int64
	DBErrors          atomic.Int64
}

func (m *Metrics) HandleMetrics(hub *Hub) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		hub.mu.RLock()
		activeRooms := len(hub.rooms)
		hub.mu.RUnlock()

		w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
		fmt.Fprintf(w, "# HELP schemasync_active_connections Current open WebSocket connections\n")
		fmt.Fprintf(w, "# TYPE schemasync_active_connections gauge\n")
		fmt.Fprintf(w, "schemasync_active_connections %d\n", m.ActiveConnections.Load())

		fmt.Fprintf(w, "# HELP schemasync_active_rooms Current active collaboration rooms\n")
		fmt.Fprintf(w, "# TYPE schemasync_active_rooms gauge\n")
		fmt.Fprintf(w, "schemasync_active_rooms %d\n", activeRooms)

		fmt.Fprintf(w, "# HELP schemasync_messages_broadcast_total Total messages broadcast to clients\n")
		fmt.Fprintf(w, "# TYPE schemasync_messages_broadcast_total counter\n")
		fmt.Fprintf(w, "schemasync_messages_broadcast_total %d\n", m.MessagesBroadcast.Load())

		fmt.Fprintf(w, "# HELP schemasync_db_writes_total Total CRDT updates persisted to Postgres\n")
		fmt.Fprintf(w, "# TYPE schemasync_db_writes_total counter\n")
		fmt.Fprintf(w, "schemasync_db_writes_total %d\n", m.DBWrites.Load())

		fmt.Fprintf(w, "# HELP schemasync_db_errors_total Total Postgres persistence errors\n")
		fmt.Fprintf(w, "# TYPE schemasync_db_errors_total counter\n")
		fmt.Fprintf(w, "schemasync_db_errors_total %d\n", m.DBErrors.Load())
	}
}