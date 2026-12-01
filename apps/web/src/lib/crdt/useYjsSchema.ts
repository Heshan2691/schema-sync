"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import { IndexeddbPersistence } from "y-indexeddb";
import {
  Column,
  ColumnType,
  DatabaseSchema,
  Relation,
  TableSchema,
} from "@/lib/schema/types";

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

// Helper: Convert plain Column -> Y.Map
function columnToYMap(col: Column): Y.Map<unknown> {
  const m = new Y.Map<unknown>();
  m.set("id", col.id);
  m.set("name", col.name);
  m.set("type", col.type);
  m.set("isPrimaryKey", col.isPrimaryKey);
  m.set("isNullable", col.isNullable);
  m.set("isUnique", col.isUnique);
  if (col.defaultValue !== undefined) m.set("defaultValue", col.defaultValue);
  return m;
}

// Helper: Convert plain TableSchema -> Y.Map
function tableToYMap(table: TableSchema): Y.Map<unknown> {
  const m = new Y.Map<unknown>();
  m.set("id", table.id);
  m.set("name", table.name);
  m.set("x", table.position.x);
  m.set("y", table.position.y);

  const cols = new Y.Array<Y.Map<unknown>>();
  cols.push(table.columns.map(columnToYMap));
  m.set("columns", cols);
  return m;
}

// Helper: Convert plain Relation -> Y.Map
function relationToYMap(rel: Relation): Y.Map<unknown> {
  const m = new Y.Map<unknown>();
  m.set("id", rel.id);
  m.set("sourceTableId", rel.sourceTableId);
  m.set("sourceColumnId", rel.sourceColumnId);
  m.set("targetTableId", rel.targetTableId);
  m.set("targetColumnId", rel.targetColumnId);
  m.set("type", rel.type);
  return m;
}

// Helper: Read entire Y.Doc -> plain DatabaseSchema for React & SQL/TS generators
function readSchemaFromYDoc(ydoc: Y.Doc): DatabaseSchema {
  const yTables = ydoc.getMap<Y.Map<unknown>>("tables");
  const yRelations = ydoc.getMap<Y.Map<unknown>>("relations");

  const tables: TableSchema[] = [];
  yTables.forEach((tMap) => {
    const yCols = tMap.get("columns") as Y.Array<Y.Map<unknown>> | undefined;
    const columns: Column[] = yCols
      ? yCols.toArray().map((cMap) => ({
          id: String(cMap.get("id") ?? ""),
          name: String(cMap.get("name") ?? ""),
          type: (cMap.get("type") as ColumnType) ?? "VARCHAR",
          isPrimaryKey: Boolean(cMap.get("isPrimaryKey")),
          isNullable: Boolean(cMap.get("isNullable")),
          isUnique: Boolean(cMap.get("isUnique")),
          defaultValue: cMap.get("defaultValue") as string | undefined,
        }))
      : [];

    tables.push({
      id: String(tMap.get("id") ?? ""),
      name: String(tMap.get("name") ?? ""),
      position: {
        x: Number(tMap.get("x") ?? 0),
        y: Number(tMap.get("y") ?? 0),
      },
      columns,
    });
  });

  const relations: Relation[] = [];
  yRelations.forEach((rMap) => {
    relations.push({
      id: String(rMap.get("id") ?? ""),
      sourceTableId: String(rMap.get("sourceTableId") ?? ""),
      sourceColumnId: String(rMap.get("sourceColumnId") ?? ""),
      targetTableId: String(rMap.get("targetTableId") ?? ""),
      targetColumnId: String(rMap.get("targetColumnId") ?? ""),
      type: (rMap.get("type") as Relation["type"]) ?? "1:N",
    });
  });

  return { tables, relations };
}

export function useYjsSchema(roomId: string) {
  const [schema, setSchema] = useState<DatabaseSchema>({
    tables: [],
    relations: [],
  });
  const [isLoaded, setIsLoaded] = useState(false);
  const [ydoc, setYdoc] = useState<Y.Doc | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const ydocRef = useRef<Y.Doc | null>(null);
  const undoManagerRef = useRef<Y.UndoManager | null>(null);

  // Track browser online/offline status (client-side only to avoid SSR mismatch)
  useEffect(() => {
    setIsOnline(navigator.onLine);
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  // Initialize Y.Doc + IndexedDB + UndoManager
  useEffect(() => {
    const ydoc = new Y.Doc();
    ydocRef.current = ydoc;
    setYdoc(ydoc);

    const yTables = ydoc.getMap<Y.Map<unknown>>("tables");
    const yRelations = ydoc.getMap<Y.Map<unknown>>("relations");
    const yMeta = ydoc.getMap<unknown>("meta");

    const undoManager = new Y.UndoManager([yTables, yRelations]);
    undoManagerRef.current = undoManager;

    const syncToReact = () => {
      setSchema(readSchemaFromYDoc(ydoc));
      setCanUndo(undoManager.undoStack.length > 0);
      setCanRedo(undoManager.redoStack.length > 0);
    };

    yTables.observeDeep(syncToReact);
    yRelations.observeDeep(syncToReact);
    undoManager.on("stack-item-added", syncToReact);
    undoManager.on("stack-item-popped", syncToReact);

    // Local-first IndexedDB persistence
    const persistence = new IndexeddbPersistence(`schemasync-${roomId}`, ydoc);

    persistence.whenSynced.then(() => {
      // Seed starter tables ONLY on the very first visit to an empty room
      if (!yMeta.get("seeded") && yTables.size === 0) {
        ydoc.transact(() => {
          for (const t of INITIAL_SCHEMA.tables) {
            yTables.set(t.id, tableToYMap(t));
          }
          for (const r of INITIAL_SCHEMA.relations) {
            yRelations.set(r.id, relationToYMap(r));
          }
          yMeta.set("seeded", true);
        });
        // Clear undo stack so Ctrl+Z doesn't erase the initial seed
        undoManager.clear();
      }
      syncToReact();
      setIsLoaded(true);
    });

    return () => {
      persistence.destroy();
      undoManager.destroy();
      ydoc.destroy();
      ydocRef.current = null;
      undoManagerRef.current = null;
    };
  }, [roomId]);

  // --- Schema Mutations (all atomic Yjs transactions) ---

  const addTable = useCallback(() => {
    const ydoc = ydocRef.current;
    if (!ydoc) return;
    const yTables = ydoc.getMap<Y.Map<unknown>>("tables");
    const count = yTables.size;

    const newTable: TableSchema = {
      id: `t-${crypto.randomUUID().slice(0, 8)}`,
      name: `table_${count + 1}`,
      position: { x: 150 + count * 40, y: 120 + count * 40 },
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

    ydoc.transact(() => {
      yTables.set(newTable.id, tableToYMap(newTable));
    });
  }, []);

  const renameTable = useCallback((tableId: string, name: string) => {
    const ydoc = ydocRef.current;
    if (!ydoc) return;
    const tMap = ydoc.getMap<Y.Map<unknown>>("tables").get(tableId);
    if (!tMap) return;
    ydoc.transact(() => {
      tMap.set("name", name);
    });
  }, []);

  const moveTable = useCallback(
    (tableId: string, position: { x: number; y: number }) => {
      const ydoc = ydocRef.current;
      if (!ydoc) return;
      const tMap = ydoc.getMap<Y.Map<unknown>>("tables").get(tableId);
      if (!tMap) return;
      ydoc.transact(() => {
        tMap.set("x", Math.round(position.x));
        tMap.set("y", Math.round(position.y));
      });
    },
    []
  );

  const deleteTable = useCallback((tableId: string) => {
    const ydoc = ydocRef.current;
    if (!ydoc) return;
    const yTables = ydoc.getMap<Y.Map<unknown>>("tables");
    const yRelations = ydoc.getMap<Y.Map<unknown>>("relations");

    ydoc.transact(() => {
      yTables.delete(tableId);
      yRelations.forEach((rMap, relId) => {
        if (
          rMap.get("sourceTableId") === tableId ||
          rMap.get("targetTableId") === tableId
        ) {
          yRelations.delete(relId);
        }
      });
    });
  }, []);

  const addColumn = useCallback((tableId: string) => {
    const ydoc = ydocRef.current;
    if (!ydoc) return;
    const tMap = ydoc.getMap<Y.Map<unknown>>("tables").get(tableId);
    const yCols = tMap?.get("columns") as Y.Array<Y.Map<unknown>> | undefined;
    if (!yCols) return;

    const newCol: Column = {
      id: `c-${crypto.randomUUID().slice(0, 8)}`,
      name: "new_column",
      type: "VARCHAR",
      isPrimaryKey: false,
      isNullable: true,
      isUnique: false,
    };

    ydoc.transact(() => {
      yCols.push([columnToYMap(newCol)]);
    });
  }, []);

  const updateColumn = useCallback(
    (tableId: string, colId: string, patch: Partial<Column>) => {
      const ydoc = ydocRef.current;
      if (!ydoc) return;
      const tMap = ydoc.getMap<Y.Map<unknown>>("tables").get(tableId);
      const yCols = tMap?.get("columns") as Y.Array<Y.Map<unknown>> | undefined;
      if (!yCols) return;

      const target = yCols.toArray().find((c) => c.get("id") === colId);
      if (!target) return;

      ydoc.transact(() => {
        for (const [k, v] of Object.entries(patch)) {
          if (v !== undefined) target.set(k, v);
        }
      });
    },
    []
  );

  const deleteColumn = useCallback((tableId: string, colId: string) => {
    const ydoc = ydocRef.current;
    if (!ydoc) return;
    const tMap = ydoc.getMap<Y.Map<unknown>>("tables").get(tableId);
    const yCols = tMap?.get("columns") as Y.Array<Y.Map<unknown>> | undefined;
    if (!yCols) return;

    const index = yCols.toArray().findIndex((c) => c.get("id") === colId);
    if (index === -1) return;

    const yRelations = ydoc.getMap<Y.Map<unknown>>("relations");
    ydoc.transact(() => {
      yCols.delete(index, 1);
      yRelations.forEach((rMap, relId) => {
        if (
          rMap.get("sourceColumnId") === colId ||
          rMap.get("targetColumnId") === colId
        ) {
          yRelations.delete(relId);
        }
      });
    });
  }, []);

  const addRelation = useCallback((rel: Omit<Relation, "id">) => {
    const ydoc = ydocRef.current;
    if (!ydoc) return;
    const id = `r-${crypto.randomUUID().slice(0, 8)}`;
    ydoc.transact(() => {
      ydoc
        .getMap<Y.Map<unknown>>("relations")
        .set(id, relationToYMap({ ...rel, id }));
    });
  }, []);

  const deleteRelations = useCallback((ids: string[]) => {
    const ydoc = ydocRef.current;
    if (!ydoc) return;
    const yRelations = ydoc.getMap<Y.Map<unknown>>("relations");
    ydoc.transact(() => {
      for (const id of ids) {
        yRelations.delete(id);
      }
    });
  }, []);

  const undo = useCallback(() => undoManagerRef.current?.undo(), []);
  const redo = useCallback(() => undoManagerRef.current?.redo(), []);

  return {
    schema,
    isLoaded,
    isOnline,
    canUndo,
    canRedo,
    ydocRef,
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
    ydoc,
  };
}