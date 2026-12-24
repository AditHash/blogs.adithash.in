"use client";

import { useState } from "react";
import { call } from "@/lib/admin-client";

export default function SignOut() {
  const [failed, setFailed] = useState(false);

  const signOut = async () => {
    try {
      await call("POST", "/auth/logout");
    } catch (error) {
      if (error.code !== "sign_in_required") return setFailed(true);
    }
    // A full page load, so nothing private stays in memory.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/admin/login");
  };

  return (
    <button type="button" onClick={signOut} className="px-2 py-2 text-secondary hover:text-foreground">
      {failed ? "Could not sign out. Retry" : "Sign out"}
    </button>
  );
}
