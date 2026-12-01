"use client";

import { useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import { DatabaseSchema } from "@/lib/schema/types";
import { generatePostgresSQL } from "@/lib/schema/sqlGenerator";
import { generateTypeScript } from "@/lib/schema/tsGenerator";

interface ExportDrawerProps {
  schema: DatabaseSchema;
}

export function ExportDrawer({ schema }: ExportDrawerProps) {
  const [tab, setTab] = useState<"sql" | "ts">("sql");
  const [copied, setCopied] = useState(false);

  const output =
    tab === "sql" ? generatePostgresSQL(schema) : generateTypeScript(schema);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(output);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownload = () => {
    const blob = new Blob([output], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = tab === "sql" ? "schema.sql" : "schema.ts";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside className="flex h-full w-96 flex-col border-l border-slate-800 bg-slate-950 text-slate-100">
      {/* Tabs + Actions */}
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
        <div className="flex gap-1">
          <button
            onClick={() => setTab("sql")}
            className={`rounded-md px-3 py-1 text-xs font-medium ${
              tab === "sql"
                ? "bg-sky-500/20 text-sky-300"
                : "text-slate-400 hover:text-white"
            }`}
          >
            PostgreSQL
          </button>
          <button
            onClick={() => setTab("ts")}
            className={`rounded-md px-3 py-1 text-xs font-medium ${
              tab === "ts"
                ? "bg-sky-500/20 text-sky-300"
                : "text-slate-400 hover:text-white"
            }`}
          >
            TypeScript
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={handleCopy}
            className="flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            onClick={handleDownload}
            className="rounded-md border border-slate-700 p-1 text-slate-300 hover:bg-slate-800"
            title="Download file"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Live Code Preview */}
      <pre className="flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-emerald-300">
        <code>{output}</code>
      </pre>
    </aside>
  );
}
