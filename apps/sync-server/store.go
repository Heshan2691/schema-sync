package main

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
)

type Store struct {
	pool *pgxpool.Pool
}

func NewStore(pool *pgxpool.Pool) *Store {
	return &Store{pool: pool}
}

// InitSchema creates the room_updates table automatically on server startup
func (s *Store) InitSchema(ctx context.Context) error {
	query := `
	CREATE TABLE IF NOT EXISTS room_updates (
		id BIGSERIAL PRIMARY KEY,
		room_id TEXT NOT NULL,
		update_blob BYTEA NOT NULL,
		created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
	);
	CREATE INDEX IF NOT EXISTS idx_room_updates_room_id ON room_updates (room_id, id);
	`
	_, err := s.pool.Exec(ctx, query)
	if err != nil {
		return fmt.Errorf("init schema: %w", err)
	}
	return nil
}

// SaveUpdate appends a raw binary Yjs update message to PostgreSQL
func (s *Store) SaveUpdate(ctx context.Context, roomID string, blob []byte) error {
	_, err := s.pool.Exec(
		ctx,
		`INSERT INTO room_updates (room_id, update_blob) VALUES ($1, $2)`,
		roomID,
		blob,
	)
	return err
}

// LoadUpdates loads all persisted binary updates for a room in order
func (s *Store) LoadUpdates(ctx context.Context, roomID string) ([][]byte, error) {
	rows, err := s.pool.Query(
		ctx,
		`SELECT update_blob FROM room_updates WHERE room_id = $1 ORDER BY id ASC`,
		roomID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var updates [][]byte
	for rows.Next() {
		var blob []byte
		if err := rows.Scan(&blob); err != nil {
			return nil, err
		}
		updates = append(updates, blob)
	}
	return updates, rows.Err()
}