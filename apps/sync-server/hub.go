package main

import (
	"log"
	"net/http"
	"strings"
	"sync"

	"github.com/gorilla/websocket"
)

const (
	MsgDocUpdate byte = 1
	MsgAwareness byte = 2
)

var upgrader = websocket.Upgrader{
	// Allow local Next.js dev server (localhost:3000) to connect
	CheckOrigin: func(r *http.Request) bool { return true },
}

// Client represents a single connected browser tab
type Client struct {
	conn *websocket.Conn
	room *Room
	send chan []byte
}

// Room holds all connected clients and the accumulated Yjs updates for one board
type Room struct {
	id      string
	mu      sync.RWMutex
	clients map[*Client]bool
	updates [][]byte // Raw binary messages (each starts with MsgDocUpdate)
}

func newRoom(id string) *Room {
	return &Room{
		id:      id,
		clients: make(map[*Client]bool),
	}
}

func (r *Room) addClient(c *Client) int {
	r.mu.Lock()
	r.clients[c] = true
	count := len(r.clients)
	// Snapshot existing updates to replay to the newly joined client
	history := make([][]byte, len(r.updates))
	copy(history, r.updates)
	r.mu.Unlock()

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
	}
	r.mu.Unlock()
}

func (r *Room) broadcast(sender *Client, msg []byte) {
	r.mu.Lock()
	if len(msg) > 1 && msg[0] == MsgDocUpdate {
		// Keep a copy in room history so future clients catch up
		cp := make([]byte, len(msg))
		copy(cp, msg)
		r.updates = append(r.updates, cp)
	}
	// Collect recipients under lock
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
		default:
			// Drop message if a slow client's buffer is full
		}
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
			c.room.broadcast(c, data)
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

// Hub manages all active rooms
type Hub struct {
	mu    sync.RWMutex
	rooms map[string]*Room
}

func NewHub() *Hub {
	return &Hub{
		rooms: make(map[string]*Room),
	}
}

func (h *Hub) getOrCreateRoom(roomID string) *Room {
	h.mu.Lock()
	defer h.mu.Unlock()

	if r, ok := h.rooms[roomID]; ok {
		return r
	}
	r := newRoom(roomID)
	h.rooms[roomID] = r
	return r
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