package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"log"
	"strings"

	"github.com/redis/go-redis/v9"
)

const redisChannelPrefix = "schemasync:room:"

type PubSub struct {
	rdb      *redis.Client
	serverID string
}

func NewPubSub(rdb *redis.Client) *PubSub {
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	id := "srv-" + hex.EncodeToString(b)
	log.Printf("Initialized sync server instance ID: %s", id)
	return &PubSub{
		rdb:      rdb,
		serverID: id,
	}
}

// Frame format: [1-byte serverID len][serverID bytes][raw WebSocket binary payload]
func (p *PubSub) encodeEnvelope(payload []byte) []byte {
	idBytes := []byte(p.serverID)
	out := make([]byte, 1+len(idBytes)+len(payload))
	out[0] = byte(len(idBytes))
	copy(out[1:], idBytes)
	copy(out[1+len(idBytes):], payload)
	return out
}

func (p *PubSub) decodeEnvelope(raw []byte) (senderID string, payload []byte, ok bool) {
	if len(raw) < 2 {
		return "", nil, false
	}
	idLen := int(raw[0])
	if len(raw) < 1+idLen+1 {
		return "", nil, false
	}
	senderID = string(raw[1 : 1+idLen])
	payload = raw[1+idLen:]
	return senderID, payload, true
}

// Publish sends a room message to all other Go server instances via Redis
func (p *PubSub) Publish(ctx context.Context, roomID string, payload []byte) {
	channel := redisChannelPrefix + roomID
	if err := p.rdb.Publish(ctx, channel, p.encodeEnvelope(payload)).Err(); err != nil {
		log.Printf("[redis] publish error for room %s: %v", roomID, err)
	}
}

// StartSubscriber listens to all rooms across other Go server instances
func (p *PubSub) StartSubscriber(ctx context.Context, onMessage func(roomID string, payload []byte)) {
	sub := p.rdb.PSubscribe(ctx, redisChannelPrefix+"*")
	ch := sub.Channel()

	go func() {
		defer sub.Close()
		for {
			select {
			case <-ctx.Done():
				return
			case msg, ok := <-ch:
				if !ok {
					return
				}
				roomID := strings.TrimPrefix(msg.Channel, redisChannelPrefix)
				senderID, payload, valid := p.decodeEnvelope([]byte(msg.Payload))
				if !valid || senderID == p.serverID {
					continue // Ignore malformed frames or our own echo!
				}
				onMessage(roomID, payload)
			}
		}
	}()
}