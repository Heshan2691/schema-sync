"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as Y from "yjs";

const MSG_DOC_UPDATE = 1;
const MSG_AWARENESS = 2;

const CURSOR_COLORS = [
  "#f43f5e",
  "#38bdf8",
  "#10b981",
  "#f59e0b",
  "#a855f7",
  "#ec4899",
];

export interface PeerCursor {
  clientId: string;
  name: string;
  color: string;
  x: number;
  y: number;
  lastSeen: number;
}

function packMessage(type: number, payload: Uint8Array): Uint8Array {
  const buf = new Uint8Array(1 + payload.length);
  buf[0] = type;
  buf.set(payload, 1);
  return buf;
}

export function useWebSocketSync(roomId: string, ydoc: Y.Doc | null) {
  const [wsStatus, setWsStatus] = useState<
    "connecting" | "connected" | "disconnected"
  >("disconnected");
  const [peers, setPeers] = useState<Record<string, PeerCursor>>({});

  const wsRef = useRef<WebSocket | null>(null);
  const lastCursorSentRef = useRef<number>(0);

  // Stable random identity for this browser tab (client-side only)
  const selfRef = useRef<{
    clientId: string;
    name: string;
    color: string;
  } | null>(null);

  useEffect(() => {
    if (!selfRef.current) {
      const id = Math.random().toString(36).slice(2, 7);
      selfRef.current = {
        clientId: id,
        name: `Dev-${id.toUpperCase()}`,
        color: CURSOR_COLORS[Math.floor(Math.random() * CURSOR_COLORS.length)],
      };
    }
  }, []);

  // Clean up cursors of peers who left or stopped moving for > 8 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setPeers((prev) => {
        let changed = false;
        const next: Record<string, PeerCursor> = {};
        for (const [id, p] of Object.entries(prev)) {
          if (now - p.lastSeen < 8000) {
            next[id] = p;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 3000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!ydoc) return;

    const params = new URLSearchParams(window.location.search);
    const wsBase =
      params.get("ws") ||
      process.env.NEXT_PUBLIC_WS_URL ||
      "ws://localhost:8081";
    let closedByCleanup = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let activeWs: WebSocket | null = null;

    const connect = () => {
      if (closedByCleanup) return;
      setWsStatus("connecting");

      const ws = new WebSocket(`${wsBase}/ws/${encodeURIComponent(roomId)}`);
      ws.binaryType = "arraybuffer";
      activeWs = ws;
      wsRef.current = ws;

      ws.onopen = () => {
        if (closedByCleanup || wsRef.current !== ws) return;
        setWsStatus("connected");
        // Push our full local state so any offline edits merge immediately!
        const fullState = Y.encodeStateAsUpdate(ydoc);
        ws.send(packMessage(MSG_DOC_UPDATE, fullState));
      };

      ws.onmessage = (event) => {
        if (closedByCleanup || wsRef.current !== ws) return;
        if (!(event.data instanceof ArrayBuffer)) return;
        const bytes = new Uint8Array(event.data);
        if (bytes.length < 2) return;

        const msgType = bytes[0];
        const payload = bytes.slice(1);

        if (msgType === MSG_DOC_UPDATE) {
          Y.applyUpdate(ydoc, payload, "remote");
        } else if (msgType === MSG_AWARENESS) {
          try {
            const cursor = JSON.parse(
              new TextDecoder().decode(payload)
            ) as Omit<PeerCursor, "lastSeen">;
            if (cursor.clientId === selfRef.current?.clientId) return;
            setPeers((prev) => ({
              ...prev,
              [cursor.clientId]: { ...cursor, lastSeen: Date.now() },
            }));
          } catch {
            // Ignore malformed awareness packets
          }
        }
      };

      ws.onclose = () => {
        // Ignore stale close events from React Strict Mode's first mount!
        if (closedByCleanup || wsRef.current !== ws) return;
        setWsStatus("disconnected");
        wsRef.current = null;
        reconnectTimer = setTimeout(connect, 2000);
      };

      ws.onerror = () => {
        if (closedByCleanup || wsRef.current !== ws) return;
        ws.close();
      };
    };

    const handleLocalUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === "remote") return;
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(packMessage(MSG_DOC_UPDATE, update));
      }
    };

    ydoc.on("update", handleLocalUpdate);
    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ydoc.off("update", handleLocalUpdate);
      if (wsRef.current === activeWs) {
        wsRef.current = null;
      }
      activeWs?.close();
    };
  }, [roomId, ydoc]);

  const sendCursor = useCallback((x: number, y: number) => {
    const now = Date.now();
    if (now - lastCursorSentRef.current < 40) return;
    lastCursorSentRef.current = now;

    const ws = wsRef.current;
    const self = selfRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !self) return;

    const payload = new TextEncoder().encode(
      JSON.stringify({ ...self, x, y })
    );
    ws.send(packMessage(MSG_AWARENESS, payload));
  }, []);

  return {
    wsStatus,
    peers: Object.values(peers),
    sendCursor,
  };
}