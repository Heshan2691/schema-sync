import { describe, it, expect } from "vitest";
import { DatabaseSchema } from "./types";
import { generatePostgresSQL } from "./sqlGenerator";
import { generateTypeScript } from "./tsGenerator";

const sampleSchema: DatabaseSchema = {
  tables: [
    {
      id: "t1",
      name: "users",
      position: { x: 0, y: 0 },
      columns: [
        {
          id: "c1",
          name: "id",
          type: "UUID",
          isPrimaryKey: true,
          isNullable: false,
          isUnique: true,
          defaultValue: "gen_random_uuid()",
        },
        {
          id: "c2",
          name: "email",
          type: "VARCHAR",
          isPrimaryKey: false,
          isNullable: false,
          isUnique: true,
        },
        {
          id: "c3",
          name: "bio",
          type: "TEXT",
          isPrimaryKey: false,
          isNullable: true,
          isUnique: false,
        },
      ],
    },
    {
      id: "t2",
      name: "user_orders",
      position: { x: 300, y: 0 },
      columns: [
        {
          id: "c4",
          name: "id",
          type: "UUID",
          isPrimaryKey: true,
          isNullable: false,
          isUnique: true,
        },
        {
          id: "c5",
          name: "user_id",
          type: "UUID",
          isPrimaryKey: false,
          isNullable: false,
          isUnique: false,
        },
      ],
    },
  ],
  relations: [
    {
      id: "r1",
      sourceTableId: "t2",
      sourceColumnId: "c5",
      targetTableId: "t1",
      targetColumnId: "c1",
      type: "1:N",
    },
  ],
};

describe("Schema Code Generators", () => {
  it("generates valid PostgreSQL DDL with foreign keys", () => {
    const sql = generatePostgresSQL(sampleSchema);

    expect(sql).toContain('CREATE TABLE "users"');
    expect(sql).toContain('"id" UUID PRIMARY KEY DEFAULT gen_random_uuid()');
    expect(sql).toContain('"email" VARCHAR NOT NULL UNIQUE');
    expect(sql).toContain('FOREIGN KEY ("user_id")');
    expect(sql).toContain('REFERENCES "users" ("id")');
  });

  it("generates PascalCase TypeScript interfaces with nullable fields", () => {
    const ts = generateTypeScript(sampleSchema);

    expect(ts).toContain("export interface Users");
    expect(ts).toContain("export interface UserOrders");
    expect(ts).toContain("email: string;");
    expect(ts).toContain("bio: string | null;");
  });

  it("handles empty schemas gracefully", () => {
    const empty: DatabaseSchema = { tables: [], relations: [] };
    expect(generatePostgresSQL(empty)).toContain("Add tables");
    expect(generateTypeScript(empty)).toContain("Add tables");
  });
});