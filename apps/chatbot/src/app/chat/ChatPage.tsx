"use client";

import { useSearchParams } from "next/navigation";
import { ChatApp } from "@/components/chat/ChatApp";

export function ChatPage() {
  const params = useSearchParams();
  return (
    <div className="h-dvh">
      <ChatApp variant="page" initialTopic={params.get("topic")} />
    </div>
  );
}
