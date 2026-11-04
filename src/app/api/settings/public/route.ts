import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

type PublicSettingsResponse = {
  version: string;
  whatsNew: {
    title: string;
    releaseDate: string;
    changes: string[];
  };
  maintenance: {
    enabled: boolean;
    message: string;
  };
  reporting: {
    answeredNoteEnabled: boolean;
  };
};

const DEFAULT_PUBLIC_SETTINGS: PublicSettingsResponse = {
  version: "1.0.2 beta",
  whatsNew: {
    title: "Dashboard Update",
    releaseDate: "04 Mar 2026",
    changes: [
      "Added ticket transfer to another department from Kanban (My Tickets).",
      "Added Admin > Develop page and moved webhook testing tools from All Tickets.",
      "Refined All Tickets filtering with a cleaner UI: search + Open Filters modal.",
      "Improved filter experience with customizable, combinable parameters and date range (From/To).",
      "Added version-based What's New popup support with Don't show again behavior.",
    ],
  },
  maintenance: {
    enabled: false,
    message: "System is currently under maintenance. Some features may be unstable.",
  },
  reporting: {
    answeredNoteEnabled: false,
  },
};

const toChanges = (raw: string | null | undefined) => {
  if (!raw || !raw.trim()) {
    return DEFAULT_PUBLIC_SETTINGS.whatsNew.changes;
  }

  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const changes = parsed.map((item) => String(item).trim()).filter(Boolean);
      if (changes.length > 0) {
        return changes;
      }
    }
  } catch {
    const lineBased = raw
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    if (lineBased.length > 0) {
      return lineBased;
    }
  }

  return DEFAULT_PUBLIC_SETTINGS.whatsNew.changes;
};

export const GET = async () => {
  try {
    const keys = [
      "web_app_version",
      "whats_new_title",
      "whats_new_release_date",
      "whats_new_changes",
      "maintenance_mode",
      "maintenance_message",
      "answered_note_enabled",
    ];

    const settings = await prisma.settings.findMany({
      where: {
        key: { in: keys },
      },
    });

    const byKey = settings.reduce((acc, setting) => {
      acc[setting.key] = setting.value;
      return acc;
    }, {} as Record<string, string>);

    return NextResponse.json({
      version: byKey.web_app_version?.trim() || DEFAULT_PUBLIC_SETTINGS.version,
      whatsNew: {
        title: byKey.whats_new_title?.trim() || DEFAULT_PUBLIC_SETTINGS.whatsNew.title,
        releaseDate:
          byKey.whats_new_release_date?.trim() || DEFAULT_PUBLIC_SETTINGS.whatsNew.releaseDate,
        changes: toChanges(byKey.whats_new_changes),
      },
      maintenance: {
        enabled: byKey.maintenance_mode === "true",
        message:
          byKey.maintenance_message?.trim() || DEFAULT_PUBLIC_SETTINGS.maintenance.message,
      },
      reporting: {
        answeredNoteEnabled:
          byKey.answered_note_enabled === "true" ||
          DEFAULT_PUBLIC_SETTINGS.reporting.answeredNoteEnabled,
      },
    });
  } catch (error) {
    console.error("Error fetching public settings:", error);
    return NextResponse.json(DEFAULT_PUBLIC_SETTINGS);
  }
};
