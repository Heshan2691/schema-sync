"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { SchemaCanvas } from "@/components/SchemaCanvas";

function BoardContent() {
  const params = useParams<{ roomId: string }>();
  const roomId = params?.roomId || "demo-room";
  return <SchemaCanvas roomId={roomId} />;
}

export default function BoardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen w-screen items-center justify-center bg-slate-950 text-sm text-slate-400">
          Loading board...
        </div>
      }
    >
      <BoardContent />
    </Suspense>
  );
}
