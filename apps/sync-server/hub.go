package main

import (
	"context"
	"log"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

const (
	MsgDocUpdate byte = 1
	MsgAwareness byte = 2
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool { return true },
}

type Client struct {
	conn *websocket.Conn
	room *Room
	send chan []byte
}

type Room struct {
	id      string
	hub     *Hub
	mu      sync.RWMutex
	clients map[*Client]bool
	updates [][]byte
}

type Hub struct {
	mu      sync.RWMutex
	rooms   map[string]*Room
	store   *Store
	pubsub  *PubSub
	metrics *Metrics
}

func NewHub(store *Store, pubsub *PubSub, metrics *Metrics) *Hub {
	return &Hub{
		rooms:   make(map[string]*Room),
		store:   store,
		pubsub:  pubsub,
		metrics: metrics,
	}
}

func newRoom(id string, hub *Hub, initialUpdates [][]byte) *Room {
	return &Room{
		id:      id,
		hub:     hub,
		clients: make(map[*Client]bool),
		updates: initialUpdates,
	}
}

func (r *Room) addClient(c *Client) int {
	r.mu.Lock()
	r.clients[c] = true
	count := len(r.clients)
	history := make([][]byte, len(r.updates))
	copy(history, r.updates)
	r.mu.Unlock()

	if r.hub.metrics != nil {
		r.hub.metrics.ActiveConnections.Add(1)
	}

	for _, u := range history {
		c.send <- u
	}
	return count
}

func (r *Room) removeClient(c *Client) {
	r.mu.Lock()
	if _, ok := r.clients[c]; ok {
		delete(r.clients, c)
		close(c.send)
		if r.hub.metrics != nil {
			r.hub.metrics.ActiveConnections.Add(-1)
		}
	}
	r.mu.Unlock()
}

// broadcastLocal fans out a message to local clients (and caches doc updates in memory)
func (r *Room) broadcastLocal(sender *Client, msg []byte) {
	r.mu.Lock()
	if len(msg) > 1 && msg[0] == MsgDocUpdate {
		cp := make([]byte, len(msg))
		copy(cp, msg)
		r.updates = append(r.updates, cp)
	}
	recipients := make([]*Client, 0, len(r.clients))
	for c := range r.clients {
		if c != sender {
			recipients = append(recipients, c)
		}
	}
	r.mu.Unlock()

	for _, c := range recipients {
		select {
		case c.send <- msg:
			if r.hub.metrics != nil {
				r.hub.metrics.MessagesBroadcast.Add(1)
			}
		default:
		}
	}
}

// handleClientMessage handles a message from a directly connected browser tab
func (r *Room) handleClientMessage(sender *Client, msg []byte) {
	// 1. Broadcast immediately to local clients on this Go server (<1ms)
	r.broadcastLocal(sender, msg)

	// 2. Persist document updates asynchronously to PostgreSQL
	if len(msg) > 1 && msg[0] == MsgDocUpdate && r.hub.store != nil {
		cp := make([]byte, len(msg))
		copy(cp, msg)
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
			defer cancel()
			if err := r.hub.store.SaveUpdate(ctx, r.id, cp); err != nil {
				log.Printf("[postgres] save error for room %s: %v", r.id, err)
				if r.hub.metrics != nil {
					r.hub.metrics.DBErrors.Add(1)
				}
			} else if r.hub.metrics != nil {
				r.hub.metrics.DBWrites.Add(1)
			}
		}()
	}

	// 3. Publish to Redis Pub/Sub so other Go server instances receive it
	if r.hub.pubsub != nil {
		cp := make([]byte, len(msg))
		copy(cp, msg)
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			defer cancel()
			r.hub.pubsub.Publish(ctx, r.id, cp)
		}()
	}
}

func (c *Client) readPump() {
	defer func() {
		c.room.removeClient(c)
		_ = c.conn.Close()
		log.Printf("[room:%s] client disconnected", c.room.id)
	}()

	for {
		msgType, data, err := c.conn.ReadMessage()
		if err != nil {
			log.Printf("[room:%s] read error: %v", c.room.id, err)
			break
		}
		if msgType == websocket.BinaryMessage && len(data) > 0 {
			c.room.handleClientMessage(c, data)
		}
	}
}

func (c *Client) writePump() {
	defer func() {
		_ = c.conn.Close()
	}()

	for msg := range c.send {
		if err := c.conn.WriteMessage(websocket.BinaryMessage, msg); err != nil {
			break
		}
	}
}

func (h *Hub) getOrCreateRoom(roomID string) *Room {
	h.mu.Lock()
	defer h.mu.Unlock()

	if r, ok := h.rooms[roomID]; ok {
		return r
	}

	// Cold room: hydrate history from PostgreSQL
	var persisted [][]byte
	if h.store != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		updates, err := h.store.LoadUpdates(ctx, roomID)
		if err != nil {
			log.Printf("[postgres] load error for room %s: %v", roomID, err)
		} else {
			persisted = updates
			if len(persisted) > 0 {
				log.Printf("[room:%s] hydrated %d updates from PostgreSQL", roomID, len(persisted))
			}
		}
	}

	r := newRoom(roomID, h, persisted)
	h.rooms[roomID] = r
	return r
}

// BroadcastFromRemote delivers messages received from another Go server via Redis Pub/Sub
func (h *Hub) BroadcastFromRemote(roomID string, msg []byte) {
	h.mu.RLock()
	room, exists := h.rooms[roomID]
	h.mu.RUnlock()

	if !exists {
		return // No local clients in this room on this server
	}
	room.broadcastLocal(nil, msg)
}

func (h *Hub) HandleWS(w http.ResponseWriter, r *http.Request) {
	roomID := strings.TrimPrefix(r.URL.Path, "/ws/")
	roomID = strings.TrimSpace(roomID)
	if roomID == "" {
		http.Error(w, "missing room id", http.StatusBadRequest)
		return
	}

	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("WebSocket upgrade failed: %v", err)
		return
	}

	room := h.getOrCreateRoom(roomID)
	client := &Client{
		conn: conn,
		room: room,
		send: make(chan []byte, 256),
	}

	go client.writePump()
	total := room.addClient(client)
	log.Printf("[room:%s] client connected (total clients: %d)", roomID, total)
	go client.readPump()
}