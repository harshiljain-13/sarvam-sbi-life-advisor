import { Suspense } from "react";
import { ChatPage } from "./ChatPage";

export default function Page() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-canvas" />}>
      <ChatPage />
    </Suspense>
  );
}
