"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  type Connection,
  type Edge,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Code2,
  Database,
  Plus,
  Redo2,
  Undo2,
  Wifi,
  WifiOff,
  Users,
} from "lucide-react";

import { useYjsSchema } from "@/lib/crdt/useYjsSchema";
import { TableNode, TableNodeType } from "./TableNode";
import { ExportDrawer } from "./ExportDrawer";
import { useWebSocketSync } from "@/lib/crdt/useWebSocketSync";

const nodeTypes = { tableNode: TableNode };

export function SchemaCanvas({ roomId = "demo-room" }: { roomId?: string }) {
  const {
    schema,
    isLoaded,
    isOnline,
    canUndo,
    canRedo,
    ydoc, // <-- add this line
    addTable,
    renameTable,
    moveTable,
    deleteTable,
    addColumn,
    updateColumn,
    deleteColumn,
    addRelation,
    deleteRelations,
    undo,
    redo,
  } = useYjsSchema(roomId);

  const [showExport, setShowExport] = useState(true);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<TableNodeType>([]);
  const { wsStatus, peers, sendCursor } = useWebSocketSync(roomId, ydoc);

  // Keyboard shortcuts: Ctrl+Z (Undo) and Ctrl+Y / Ctrl+Shift+Z (Redo)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        if (e.shiftKey) {
          e.preventDefault();
          redo();
        } else {
          e.preventDefault();
          undo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [undo, redo]);

  // Sync Yjs schema -> React Flow nodes while preserving internal measured/dragging state
  useEffect(() => {
    setRfNodes((prevNodes) => {
      const prevMap = new Map(prevNodes.map((n) => [n.id, n]));
      return schema.tables.map((table) => {
        const existing = prevMap.get(table.id);
        return {
          ...existing,
          id: table.id,
          type: "tableNode",
          position: existing?.dragging ? existing.position : table.position,
          data: {
            table,
            onRenameTable: renameTable,
            onDeleteTable: deleteTable,
            onAddColumn: addColumn,
            onUpdateColumn: updateColumn,
            onDeleteColumn: deleteColumn,
          },
        };
      });
    });
  }, [
    schema.tables,
    renameTable,
    deleteTable,
    addColumn,
    updateColumn,
    deleteColumn,
    setRfNodes,
  ]);

  const onNodeDragStop = useCallback(
    (_: React.MouseEvent, node: TableNodeType) => {
      moveTable(node.id, node.position);
    },
    [moveTable],
  );

  const onConnect = useCallback(
    (conn: Connection) => {
      if (
        !conn.source ||
        !conn.target ||
        !conn.sourceHandle ||
        !conn.targetHandle
      ) {
        return;
      }
      addRelation({
        sourceTableId: conn.source,
        sourceColumnId: conn.sourceHandle.replace(/-source$/, ""),
        targetTableId: conn.target,
        targetColumnId: conn.targetHandle.replace(/-target$/, ""),
        type: "1:N",
      });
    },
    [addRelation],
  );

  const onEdgesDelete = useCallback(
    (deletedEdges: Edge[]) => {
      deleteRelations(deletedEdges.map((e) => e.id));
      setSelectedEdgeId(null);
    },
    [deleteRelations],
  );

  const edges: Edge[] = useMemo(
    () =>
      schema.relations.map((r) => {
        const isSelected = r.id === selectedEdgeId;
        return {
          id: r.id,
          source: r.sourceTableId,
          sourceHandle: `${r.sourceColumnId}-source`,
          target: r.targetTableId,
          targetHandle: `${r.targetColumnId}-target`,
          selected: isSelected,
          interactionWidth: 20,
          animated: true,
          style: {
            stroke: isSelected ? "#f59e0b" : "#38bdf8",
            strokeWidth: isSelected ? 3 : 2,
          },
        };
      }),
    [schema.relations, selectedEdgeId],
  );

  return (
    <div className="flex h-screen w-screen flex-col bg-slate-950 text-white">
      <header className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-sky-400" />
            <span className="font-semibold tracking-tight">SchemaSync</span>
          </div>

          <span
            className={`flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
              wsStatus === "connected"
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-amber-500/15 text-amber-300"
            }`}
          >
            {wsStatus === "connected" ? (
              <Wifi className="h-3 w-3" />
            ) : (
              <WifiOff className="h-3 w-3" />
            )}
            {!isLoaded
              ? "Loading local DB..."
              : wsStatus === "connected"
                ? `Live Sync (${roomId})`
                : isOnline
                  ? "Reconnecting... (Local)"
                  : "Offline — Saving locally"}
          </span>

          {peers.length > 0 && (
            <span className="flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] text-sky-300">
              <Users className="h-3 w-3" /> {peers.length + 1} online
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-slate-700">
            <button
              onClick={undo}
              disabled={!canUndo}
              className="rounded-l-lg px-2 py-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-35"
              title="Undo (Ctrl+Z)"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              onClick={redo}
              disabled={!canRedo}
              className="rounded-r-lg border-l border-slate-700 px-2 py-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-35"
              title="Redo (Ctrl+Y)"
            >
              <Redo2 className="h-4 w-4" />
            </button>
          </div>

          <button
            onClick={addTable}
            className="flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-sky-400"
          >
            <Plus className="h-4 w-4" /> Add Table
          </button>

          <button
            onClick={() => setShowExport((v) => !v)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <Code2 className="h-4 w-4" />{" "}
            {showExport ? "Hide Code" : "Export Code"}
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        <div
          className="relative flex-1"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            sendCursor(e.clientX - rect.left, e.clientY - rect.top);
          }}
        >
          <ReactFlow
            nodes={rfNodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onNodeDragStop={onNodeDragStop}
            onConnect={onConnect}
            onEdgesDelete={onEdgesDelete}
            onEdgeClick={(_, edge) => setSelectedEdgeId(edge.id)}
            onPaneClick={() => setSelectedEdgeId(null)}
            fitView
          >
            <Background color="#1e293b" gap={20} />
            <Controls />
            <MiniMap nodeColor="#334155" maskColor="rgba(15,23,42,0.7)" />
          </ReactFlow>

          {peers.map((peer) => (
            <div
              key={peer.clientId}
              className="pointer-events-none absolute z-50 transition-transform duration-75"
              style={{
                transform: `translate(${peer.x}px, ${peer.y}px)`,
                top: 0,
                left: 0,
              }}
            >
              <div
                className="h-3 w-3 rounded-full border-2 border-white shadow"
                style={{ backgroundColor: peer.color }}
              />
              <span
                className="ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold text-white shadow"
                style={{ backgroundColor: peer.color }}
              >
                {peer.name}
              </span>
            </div>
          ))}
        </div>

        {showExport && <ExportDrawer schema={schema} />}
      </div>
    </div>
  );
}
