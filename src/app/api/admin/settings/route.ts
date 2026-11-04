import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { emitDiscordConfigChanged } from "@/lib/discord-config-events";
import { requireAdmin } from "@/lib/auth";
import {
  getCurrentAssignAlgorithm,
  isValidAssignAlgorithm,
  recordAssignAlgorithmChange,
} from "@/lib/assignment-algorithm";

export const GET = async (request: Request) => {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) {
    return unauthorized;
  }

  try {
    const settings = await prisma.settings.findMany();
    
    // Convert array to object for easier frontend usage
    const settingsObject = settings.reduce((acc, setting) => {
      acc[setting.key] = {
        value: setting.value,
        description: setting.description,
      };
      return acc;
    }, {} as Record<string, { value: string; description: string | null }>);

    return NextResponse.json({ settings: settingsObject });
  } catch (error) {
    console.error("Error fetching settings:", error);
    return NextResponse.json(
      { error: "Failed to fetch settings" },
      { status: 500 }
    );
  }
};

export const PUT = async (request: Request) => {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) {
    return unauthorized;
  }

  try {
    const body = await request.json();
    const { settings } = body;

    if (!settings || typeof settings !== "object") {
      return NextResponse.json(
        { error: "Invalid settings data" },
        { status: 400 }
      );
    }

    const settingEntries = Object.entries(settings);
    const requestedAssignAlgorithm =
      typeof settings?.assign_algorithm?.value === "string"
        ? settings.assign_algorithm.value.trim()
        : null;

    const previousAssignAlgorithm = await getCurrentAssignAlgorithm();

    if (requestedAssignAlgorithm && !isValidAssignAlgorithm(requestedAssignAlgorithm)) {
      return NextResponse.json(
        {
          error: "Invalid assignment algorithm value",
        },
        { status: 400 }
      );
    }

    // Update or create each setting
    const updates = settingEntries.map(([key, data]) => {
      const { value, description } = data as { value: string; description?: string };
      return prisma.settings.upsert({
        where: { key },
        update: { value, description },
        create: { key, value, description },
      });
    });

    await Promise.all(updates);

    if (
      requestedAssignAlgorithm &&
      requestedAssignAlgorithm !== previousAssignAlgorithm &&
      isValidAssignAlgorithm(requestedAssignAlgorithm)
    ) {
      const changedBy =
        typeof body?.changedBy === "string" && body.changedBy.trim()
          ? body.changedBy.trim()
          : "Admin";

      await recordAssignAlgorithmChange({
        previousAlgorithm: previousAssignAlgorithm,
        newAlgorithm: requestedAssignAlgorithm,
        changedBy,
      });
    }

    const shouldReloadDiscordBot = settingEntries.some(([key]) =>
      ["discord_bot_token", "discord_channel_id", "discord_webhook_url"].includes(key)
    );

    if (shouldReloadDiscordBot) {
      try {
        await emitDiscordConfigChanged();
      } catch (reloadError) {
        return NextResponse.json(
          {
            success: false,
            error: "Settings saved, but Discord bot reload failed",
            details:
              reloadError instanceof Error
                ? reloadError.message
                : "Unknown Discord reload error",
          },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error updating settings:", error);
    return NextResponse.json(
      { error: "Failed to update settings" },
      { status: 500 }
    );
  }
};
