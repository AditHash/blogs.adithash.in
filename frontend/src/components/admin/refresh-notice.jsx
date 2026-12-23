"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { call } from "@/lib/admin-client";

export default function RefreshNotice() {
  const router = useRouter();
  const [state, setState] = useState("idle");

  const retry = async () => {
    setState("working");
    const result = await call("POST", "/admin/cache/refresh").catch(() => null);
    setState(result && !result.refresh_pending ? "idle" : "failed");
    if (result && !result.refresh_pending) router.refresh();
  };

  return (
    <div role="status" className="mt-6 flex flex-wrap items-center justify-between gap-3 border-l-2 border-warning py-1 pl-4 text-sm">
      <p>
        {state === "failed"
          ? "The public pages still have not confirmed the update."
          : "Your change is saved, but public pages may show the previous version for a while."}
      </p>
      <button type="button" onClick={retry} disabled={state === "working"} className="button">
        {state === "working" ? "Updating" : "Update now"}
      </button>
    </div>
  );
}
