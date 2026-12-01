package main

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"
	"github.com/redis/go-redis/v9"
)

func main() {
	// Load .env file in local development (ignored if missing in production)
	_ = godotenv.Load()

	port := getEnv("PORT", "8080")
	dbURL := getEnv("DATABASE_URL", "postgres://schemasync:schemasync_dev_password@localhost:5432/schemasync?sslmode=disable")
	redisAddr := getEnv("REDIS_ADDR", "localhost:6379")

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	// 1. Connect to PostgreSQL using a connection pool
	dbPool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		log.Fatalf("Unable to connect to Postgres: %v", err)
	}
	defer dbPool.Close()

	// 2. Connect to Redis (supports REDIS_URL with TLS/auth for Upstash, or REDIS_ADDR locally)
	var redisOpts *redis.Options
	if redisURL := os.Getenv("REDIS_URL"); redisURL != "" {
		redisOpts, err = redis.ParseURL(redisURL)
		if err != nil {
			log.Fatalf("Invalid REDIS_URL: %v", err)
		}
	} else {
		redisOpts = &redis.Options{Addr: redisAddr}
	}
	rdb := redis.NewClient(redisOpts)
	defer rdb.Close()

	// 3. Initialize PostgreSQL schema & Redis Pub/Sub
	store := NewStore(dbPool)
	if err := store.InitSchema(ctx); err != nil {
		log.Fatalf("Failed to initialize DB schema: %v", err)
	}

	metrics := &Metrics{}
	pubsub := NewPubSub(rdb)
	hub := NewHub(store, pubsub, metrics)
	pubsub.StartSubscriber(ctx, hub.BroadcastFromRemote)

	// 4. Register HTTP routes
	mux := http.NewServeMux()
	mux.HandleFunc("/ws/", hub.HandleWS)
	mux.HandleFunc("/metrics", metrics.HandleMetrics(hub))
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		checkCtx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()

		pgErr := dbPool.Ping(checkCtx)
		redisErr := rdb.Ping(checkCtx).Err()

		status := "ok"
		httpCode := http.StatusOK
		if pgErr != nil || redisErr != nil {
			status = "degraded"
			httpCode = http.StatusServiceUnavailable
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(httpCode)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"status":   status,
			"postgres": pgErr == nil,
			"redis":    redisErr == nil,
		})
	})

	srv := &http.Server{
		Addr:    ":" + port,
		Handler: mux,
	}

	go func() {
		log.Printf("Sync server listening on http://localhost:%s", port)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("Server error: %v", err)
		}
	}()

	<-ctx.Done()
	log.Println("Shutting down gracefully...")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
	log.Println("Server exited cleanly.")
}

func getEnv(key, fallback string) string {
	if val := os.Getenv(key); val != "" {
		return val
	}
	return fallback
}