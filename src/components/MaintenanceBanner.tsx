"use client";

import { useEffect, useState } from "react";

type PublicSettingsPayload = {
  maintenance?: {
    enabled?: boolean;
    message?: string;
  };
};

const DEFAULT_MESSAGE = "System is currently under maintenance. Some features may be unstable.";

export default function MaintenanceBanner() {
  const [enabled, setEnabled] = useState(false);
  const [message, setMessage] = useState(DEFAULT_MESSAGE);

  useEffect(() => {
    let mounted = true;

    const fetchMaintenanceStatus = async () => {
      try {
        const response = await fetch("/api/settings/public", { cache: "no-store" });
        const data = (await response.json()) as PublicSettingsPayload;

        if (!mounted) return;

        const nextEnabled = Boolean(data?.maintenance?.enabled);
        const nextMessage =
          typeof data?.maintenance?.message === "string" && data.maintenance.message.trim()
            ? data.maintenance.message.trim()
            : DEFAULT_MESSAGE;

        setEnabled(nextEnabled);
        setMessage(nextMessage);
      } catch {
        if (!mounted) return;
        setEnabled(false);
      }
    };

    void fetchMaintenanceStatus();
    const interval = window.setInterval(fetchMaintenanceStatus, 30000);

    return () => {
      mounted = false;
      window.clearInterval(interval);
    };
  }, []);

  if (!enabled) {
    return null;
  }

  return (
    <div className="border-b border-amber-300 bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">
      <span className="font-semibold uppercase tracking-[0.08em]">Maintenance notice:</span>{" "}
      <span>{message}</span>
    </div>
  );
}
