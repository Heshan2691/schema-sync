import { ColumnType, DatabaseSchema } from "./types";

const SQL_TO_TS_TYPE: Record<ColumnType, string> = {
  UUID: "string",
  VARCHAR: "string",
  TEXT: "string",
  INTEGER: "number",
  BIGINT: "number",
  DECIMAL: "number",
  BOOLEAN: "boolean",
  TIMESTAMP: "string",
  JSONB: "Record<string, unknown>",
};

function toPascalCase(name: string): string {
  return name
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("");
}

export function generateTypeScript(schema: DatabaseSchema): string {
  if (schema.tables.length === 0) {
    return "// Add tables to generate TypeScript interfaces";
  }

  return schema.tables
    .map((table) => {
      const interfaceName = toPascalCase(table.name);
      const fields = table.columns.map((col) => {
        const baseType = SQL_TO_TS_TYPE[col.type] ?? "unknown";
        const tsType = col.isNullable ? `${baseType} | null` : baseType;
        return `  ${col.name}: ${tsType};`;
      });

      return `export interface ${interfaceName} {\n${fields.join("\n")}\n}`;
    })
    .join("\n\n");
}