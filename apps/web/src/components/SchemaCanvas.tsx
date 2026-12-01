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
import { Code2, Database, Plus } from "lucide-react";

import { Column, DatabaseSchema, TableSchema } from "@/lib/schema/types";
import { TableNode, TableNodeType } from "./TableNode";
import { ExportDrawer } from "./ExportDrawer";

const nodeTypes = { tableNode: TableNode };

const INITIAL_SCHEMA: DatabaseSchema = {
  tables: [
    {
      id: "t-users",
      name: "users",
      position: { x: 80, y: 100 },
      columns: [
        {
          id: "c-u-id",
          name: "id",
          type: "UUID",
          isPrimaryKey: true,
          isNullable: false,
          isUnique: true,
          defaultValue: "gen_random_uuid()",
        },
        {
          id: "c-u-email",
          name: "email",
          type: "VARCHAR",
          isPrimaryKey: false,
          isNullable: false,
          isUnique: true,
        },
        {
          id: "c-u-created",
          name: "created_at",
          type: "TIMESTAMP",
          isPrimaryKey: false,
          isNullable: false,
          isUnique: false,
          defaultValue: "now()",
        },
      ],
    },
    {
      id: "t-orders",
      name: "orders",
      position: { x: 500, y: 120 },
      columns: [
        {
          id: "c-o-id",
          name: "id",
          type: "UUID",
          isPrimaryKey: true,
          isNullable: false,
          isUnique: true,
        },
        {
          id: "c-o-user",
          name: "user_id",
          type: "UUID",
          isPrimaryKey: false,
          isNullable: false,
          isUnique: false,
        },
        {
          id: "c-o-total",
          name: "total",
          type: "DECIMAL",
          isPrimaryKey: false,
          isNullable: false,
          isUnique: false,
        },
      ],
    },
  ],
  relations: [
    {
      id: "r-1",
      sourceTableId: "t-orders",
      sourceColumnId: "c-o-user",
      targetTableId: "t-users",
      targetColumnId: "c-u-id",
      type: "1:N",
    },
  ],
};

export function SchemaCanvas() {
  const [schema, setSchema] = useState<DatabaseSchema>(INITIAL_SCHEMA);
  const [showExport, setShowExport] = useState(true);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  // React Flow manages smooth 60fps dragging & internal node measurements
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<TableNodeType>([]);

  const addTable = useCallback(() => {
    setSchema((prev) => {
      const newTable: TableSchema = {
        id: `t-${crypto.randomUUID().slice(0, 8)}`,
        name: `table_${prev.tables.length + 1}`,
        position: {
          x: 150 + prev.tables.length * 40,
          y: 120 + prev.tables.length * 40,
        },
        columns: [
          {
            id: `c-${crypto.randomUUID().slice(0, 8)}`,
            name: "id",
            type: "UUID",
            isPrimaryKey: true,
            isNullable: false,
            isUnique: true,
          },
        ],
      };
      return { ...prev, tables: [...prev.tables, newTable] };
    });
  }, []);

  const renameTable = useCallback((tableId: string, name: string) => {
    setSchema((prev) => ({
      ...prev,
      tables: prev.tables.map((t) => (t.id === tableId ? { ...t, name } : t)),
    }));
  }, []);

  const deleteTable = useCallback((tableId: string) => {
    setSchema((prev) => ({
      tables: prev.tables.filter((t) => t.id !== tableId),
      relations: prev.relations.filter(
        (r) => r.sourceTableId !== tableId && r.targetTableId !== tableId,
      ),
    }));
  }, []);

  const addColumn = useCallback((tableId: string) => {
    const newCol: Column = {
      id: `c-${crypto.randomUUID().slice(0, 8)}`,
      name: "new_column",
      type: "VARCHAR",
      isPrimaryKey: false,
      isNullable: true,
      isUnique: false,
    };
    setSchema((prev) => ({
      ...prev,
      tables: prev.tables.map((t) =>
        t.id === tableId ? { ...t, columns: [...t.columns, newCol] } : t,
      ),
    }));
  }, []);

  const updateColumn = useCallback(
    (tableId: string, colId: string, patch: Partial<Column>) => {
      setSchema((prev) => ({
        ...prev,
        tables: prev.tables.map((t) =>
          t.id === tableId
            ? {
                ...t,
                columns: t.columns.map((c) =>
                  c.id === colId ? { ...c, ...patch } : c,
                ),
              }
            : t,
        ),
      }));
    },
    [],
  );

  const deleteColumn = useCallback((tableId: string, colId: string) => {
    setSchema((prev) => ({
      tables: prev.tables.map((t) =>
        t.id === tableId
          ? { ...t, columns: t.columns.filter((c) => c.id !== colId) }
          : t,
      ),
      relations: prev.relations.filter(
        (r) => r.sourceColumnId !== colId && r.targetColumnId !== colId,
      ),
    }));
  }, []);

  // Sync schema.tables -> React Flow nodes while preserving internal measured/dragging state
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

  // Save final position back to our schema once dragging finishes
  const onNodeDragStop = useCallback(
    (_: React.MouseEvent, node: TableNodeType) => {
      setSchema((prev) => ({
        ...prev,
        tables: prev.tables.map((t) =>
          t.id === node.id ? { ...t, position: node.position } : t,
        ),
      }));
    },
    [],
  );

  const onConnect = useCallback((conn: Connection) => {
    if (
      !conn.source ||
      !conn.target ||
      !conn.sourceHandle ||
      !conn.targetHandle
    ) {
      return;
    }
    const sourceColumnId = conn.sourceHandle.replace(/-source$/, "");
    const targetColumnId = conn.targetHandle.replace(/-target$/, "");

    setSchema((prev) => ({
      ...prev,
      relations: [
        ...prev.relations,
        {
          id: `r-${crypto.randomUUID().slice(0, 8)}`,
          sourceTableId: conn.source!,
          sourceColumnId,
          targetTableId: conn.target!,
          targetColumnId,
          type: "1:N",
        },
      ],
    }));
  }, []);

  const onEdgesDelete = useCallback((deletedEdges: Edge[]) => {
    const deletedIds = new Set(deletedEdges.map((e) => e.id));
    setSchema((prev) => ({
      ...prev,
      relations: prev.relations.filter((r) => !deletedIds.has(r.id)),
    }));
  }, []);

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
        <div className="flex items-center gap-2">
          <Database className="h-5 w-5 text-sky-400" />
          <span className="font-semibold tracking-tight">SchemaSync</span>
          <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-400">
            Stage 2 MVP
          </span>
        </div>

        <div className="flex items-center gap-2">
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
        <div className="flex-1">
          <ReactFlow
            nodes={rfNodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onNodeDragStop={onNodeDragStop}
            onConnect={onConnect}
            onEdgesDelete={(deleted) => {
              onEdgesDelete(deleted);
              setSelectedEdgeId(null);
            }}
            onEdgeClick={(_, edge) => setSelectedEdgeId(edge.id)}
            onPaneClick={() => setSelectedEdgeId(null)}
            fitView
          >
            <Background color="#1e293b" gap={20} />
            <Controls />
            <MiniMap nodeColor="#334155" maskColor="rgba(15,23,42,0.7)" />
          </ReactFlow>
        </div>

        {showExport && <ExportDrawer schema={schema} />}
      </div>
    </div>
  );
}
