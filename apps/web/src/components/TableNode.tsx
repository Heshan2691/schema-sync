"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { GripVertical, KeyRound, Plus, Trash2 } from "lucide-react";
import { Column, ColumnType, TableSchema } from "@/lib/schema/types";

const COLUMN_TYPES: ColumnType[] = [
  "UUID",
  "VARCHAR",
  "TEXT",
  "INTEGER",
  "BIGINT",
  "BOOLEAN",
  "DECIMAL",
  "TIMESTAMP",
  "JSONB",
];

export interface TableNodeData extends Record<string, unknown> {
  table: TableSchema;
  onRenameTable: (tableId: string, name: string) => void;
  onDeleteTable: (tableId: string) => void;
  onAddColumn: (tableId: string) => void;
  onUpdateColumn: (
    tableId: string,
    colId: string,
    patch: Partial<Column>,
  ) => void;
  onDeleteColumn: (tableId: string, colId: string) => void;
}

export type TableNodeType = Node<TableNodeData, "tableNode">;

export function TableNode({ data }: NodeProps<TableNodeType>) {
  const {
    table,
    onRenameTable,
    onDeleteTable,
    onAddColumn,
    onUpdateColumn,
    onDeleteColumn,
  } = data;

  return (
    <div className="min-w-[300px] rounded-xl border border-slate-700 bg-slate-900 text-slate-100 shadow-xl">
      <div className="flex cursor-grab items-center justify-center rounded-t-xl bg-slate-800/80 py-1 text-slate-500 hover:bg-slate-700/80 hover:text-slate-300 active:cursor-grabbing">
        <GripVertical className="h-3.5 w-3.5 rotate-90" />
      </div>
      {/* Table Header */}
      <div className="flex cursor-grab items-center justify-between gap-2 rounded-t-xl border-b border-slate-700 bg-slate-800 px-3 py-2 active:cursor-grabbing">
        <GripVertical className="h-4 w-4 shrink-0 text-slate-400" />
        <input
          className="nodrag w-full bg-transparent text-sm font-semibold text-white outline-none focus:rounded focus:bg-slate-700/60 focus:px-1"
          value={table.name}
          onChange={(e) => onRenameTable(table.id, e.target.value)}
          placeholder="table_name"
        />
        <button
          onClick={() => onDeleteTable(table.id)}
          className="nodrag rounded p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-400"
          title="Delete table"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      {/* Columns */}
      <div className="divide-y divide-slate-800">
        {table.columns.map((col) => (
          <div
            key={col.id}
            className="relative flex items-center gap-1.5 px-3 py-1.5 text-xs hover:bg-slate-800/50"
          >
            {/* Left Handle (Target for incoming Foreign Keys) */}
            <Handle
              type="target"
              position={Position.Left}
              id={`${col.id}-target`}
              className="!h-2.5 !w-2.5 !border-slate-900 !bg-sky-400"
            />

            {/* Primary Key Toggle */}
            <button
              onClick={() =>
                onUpdateColumn(table.id, col.id, {
                  isPrimaryKey: !col.isPrimaryKey,
                })
              }
              className={`nodrag rounded p-0.5 ${
                col.isPrimaryKey
                  ? "text-amber-400"
                  : "text-slate-600 hover:text-slate-400"
              }`}
              title="Toggle Primary Key"
            >
              <KeyRound className="h-3.5 w-3.5" />
            </button>

            {/* Column Name */}
            <input
              className="nodrag w-28 bg-transparent font-mono text-slate-100 outline-none focus:rounded focus:bg-slate-700/60 focus:px-1"
              value={col.name}
              onChange={(e) =>
                onUpdateColumn(table.id, col.id, { name: e.target.value })
              }
            />

            {/* Column Type */}
            <select
              className="nodrag rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-sky-300 outline-none"
              value={col.type}
              onChange={(e) =>
                onUpdateColumn(table.id, col.id, {
                  type: e.target.value as ColumnType,
                })
              }
            >
              {COLUMN_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            {/* Nullable Toggle */}
            <button
              onClick={() =>
                onUpdateColumn(table.id, col.id, {
                  isNullable: !col.isNullable,
                })
              }
              className={`nodrag rounded px-1 py-0.5 font-mono text-[10px] ${
                col.isNullable
                  ? "bg-slate-700 text-slate-300"
                  : "bg-indigo-500/20 text-indigo-300"
              }`}
              title="Toggle Nullable"
            >
              {col.isNullable ? "NULL" : "REQ"}
            </button>

            {/* Delete Column */}
            <button
              onClick={() => onDeleteColumn(table.id, col.id)}
              className="nodrag ml-auto rounded p-0.5 text-slate-600 hover:text-red-400"
              title="Delete column"
            >
              <Trash2 className="h-3 w-3" />
            </button>

            {/* Right Handle (Source for outgoing Foreign Keys) */}
            <Handle
              type="source"
              position={Position.Right}
              id={`${col.id}-source`}
              className="!h-2.5 !w-2.5 !border-slate-900 !bg-emerald-400"
            />
          </div>
        ))}
      </div>

      {/* Add Column Button */}
      <button
        onClick={() => onAddColumn(table.id)}
        className="nodrag flex w-full items-center justify-center gap-1 rounded-b-xl border-t border-slate-800 py-1.5 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
      >
        <Plus className="h-3.5 w-3.5" /> Add Column
      </button>
    </div>
  );
}
