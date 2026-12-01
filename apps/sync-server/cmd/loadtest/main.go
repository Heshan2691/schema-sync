package main

import (
	"encoding/binary"
	"flag"
	"fmt"
	"log"
	"sort"
	"sync"
	"sync/atomic"
	"time"

	"github.com/gorilla/websocket"
)

func main() {
	url := flag.String("url", "ws://localhost:8081/ws/bench-room", "WebSocket room URL")
	clients := flag.Int("clients", 100, "Number of concurrent clients")
	messages := flag.Int("messages", 20, "Messages sent per client")
	flag.Parse()

	var (
		wg         sync.WaitGroup
		mu         sync.Mutex
		latencies  []time.Duration
		delivered  atomic.Int64
		connectErr atomic.Int64
	)

	conns := make([]*websocket.Conn, 0, *clients)
	log.Printf("Connecting %d concurrent clients to %s...", *clients, *url)

	for i := 0; i < *clients; i++ {
		c, _, err := websocket.DefaultDialer.Dial(*url, nil)
		if err != nil {
			connectErr.Add(1)
			continue
		}
		conns = append(conns, c)
	}
	log.Printf("Connected %d clients (errors: %d). Starting benchmark...", len(conns), connectErr.Load())

	// Start readers on all clients to measure receive latency
	for _, c := range conns {
		go func(conn *websocket.Conn) {
			for {
				_, data, err := conn.ReadMessage()
				if err != nil {
					return
				}
				// Frame: [0x02][8-byte UnixNano timestamp]
				if len(data) == 9 && data[0] == 2 {
					sentNano := int64(binary.BigEndian.Uint64(data[1:]))
					lat := time.Since(time.Unix(0, sentNano))
					delivered.Add(1)
					mu.Lock()
					latencies = append(latencies, lat)
					mu.Unlock()
				}
			}
		}(c)
	}

	start := time.Now()
	for _, c := range conns {
		wg.Add(1)
		go func(conn *websocket.Conn) {
			defer wg.Done()
			buf := make([]byte, 9)
			buf[0] = 2 // MsgAwareness
			for m := 0; m < *messages; m++ {
				binary.BigEndian.PutUint64(buf[1:], uint64(time.Now().UnixNano()))
				if err := conn.WriteMessage(websocket.BinaryMessage, buf); err != nil {
					return
				}
				time.Sleep(15 * time.Millisecond)
			}
		}(c)
	}

	wg.Wait()
	time.Sleep(300 * time.Millisecond) // Let final broadcasts land
	elapsed := time.Since(start)

	for _, c := range conns {
		_ = c.Close()
	}

	mu.Lock()
	sort.Slice(latencies, func(i, j int) bool { return latencies[i] < latencies[j] })
	mu.Unlock()

	if len(latencies) == 0 {
		log.Fatal("No messages recorded!")
	}

	p50 := latencies[len(latencies)*50/100]
	p95 := latencies[len(latencies)*95/100]
	p99 := latencies[len(latencies)*99/100]
	throughput := float64(delivered.Load()) / elapsed.Seconds()

	fmt.Println("\n========== SchemaSync Load Test Results ==========")
	fmt.Printf("Concurrent Clients : %d\n", len(conns))
	fmt.Printf("Messages Delivered : %d\n", delivered.Load())
	fmt.Printf("Throughput         : %.0f msg/sec\n", throughput)
	fmt.Printf("p50 Latency        : %v\n", p50.Round(time.Microsecond))
	fmt.Printf("p95 Latency        : %v\n", p95.Round(time.Microsecond))
	fmt.Printf("p99 Latency        : %v\n", p99.Round(time.Microsecond))
	fmt.Println("==================================================")
}
