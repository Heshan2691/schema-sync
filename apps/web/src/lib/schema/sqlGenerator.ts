import { DatabaseSchema, TableSchema } from "./types";

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function generateTableSQL(table: TableSchema): string {
  const pkColumns = table.columns.filter((col) => col.isPrimaryKey);
  const useInlinePK = pkColumns.length === 1;

  const lines: string[] = table.columns.map((col) => {
    const parts: string[] = [quoteIdent(col.name), col.type];

    if (col.isPrimaryKey && useInlinePK) {
      parts.push("PRIMARY KEY");
    }
    if (!col.isNullable && !col.isPrimaryKey) {
      parts.push("NOT NULL");
    }
    if (col.isUnique && !col.isPrimaryKey) {
      parts.push("UNIQUE");
    }
    if (col.defaultValue && col.defaultValue.trim() !== "") {
      parts.push(`DEFAULT ${col.defaultValue.trim()}`);
    }

    return `  ${parts.join(" ")}`;
  });

  // Composite Primary Key (when a table has 2+ primary key columns)
  if (pkColumns.length > 1) {
    const pkList = pkColumns.map((c) => quoteIdent(c.name)).join(", ");
    lines.push(`  PRIMARY KEY (${pkList})`);
  }

  return `CREATE TABLE ${quoteIdent(table.name)} (\n${lines.join(",\n")}\n);`;
}

export function generatePostgresSQL(schema: DatabaseSchema): string {
  if (schema.tables.length === 0) {
    return "-- Add tables to generate PostgreSQL DDL";
  }

  const tableMap = new Map(schema.tables.map((t) => [t.id, t]));
  const blocks: string[] = [];

  // 1. CREATE TABLE statements
  for (const table of schema.tables) {
    blocks.push(generateTableSQL(table));
  }

  // 2. FOREIGN KEY constraints (added after tables so table order never breaks SQL)
  const fkStatements: string[] = [];
  for (const rel of schema.relations) {
    const sourceTable = tableMap.get(rel.sourceTableId);
    const targetTable = tableMap.get(rel.targetTableId);
    if (!sourceTable || !targetTable) continue;

    const sourceCol = sourceTable.columns.find((c) => c.id === rel.sourceColumnId);
    const targetCol = targetTable.columns.find((c) => c.id === rel.targetColumnId);
    if (!sourceCol || !targetCol) continue;

    const constraintName = `fk_${sourceTable.name}_${sourceCol.name}`;
    fkStatements.push(
      `ALTER TABLE ${quoteIdent(sourceTable.name)}\n` +
        `  ADD CONSTRAINT ${quoteIdent(constraintName)}\n` +
        `  FOREIGN KEY (${quoteIdent(sourceCol.name)})\n` +
        `  REFERENCES ${quoteIdent(targetTable.name)} (${quoteIdent(targetCol.name)});`
    );
  }

  if (fkStatements.length > 0) {
    blocks.push(fkStatements.join("\n\n"));
  }

  return blocks.join("\n\n");
}