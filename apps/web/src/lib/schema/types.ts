export type ColumnType =
  | "UUID"
  | "VARCHAR"
  | "TEXT"
  | "INTEGER"
  | "BIGINT"
  | "BOOLEAN"
  | "DECIMAL"
  | "TIMESTAMP"
  | "JSONB";

export interface Column {
  id: string;
  name: string;
  type: ColumnType;
  isPrimaryKey: boolean;
  isNullable: boolean;
  isUnique: boolean;
  defaultValue?: string;
}

export interface TableSchema {
  id: string;
  name: string;
  position: { x: number; y: number };
  columns: Column[];
}

export interface Relation {
  id: string;
  sourceTableId: string;
  sourceColumnId: string;
  targetTableId: string;
  targetColumnId: string;
  type: "1:1" | "1:N" | "N:M";
}

export interface DatabaseSchema {
  tables: TableSchema[];
  relations: Relation[];
}