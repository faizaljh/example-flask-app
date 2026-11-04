import { NextResponse } from "next/server";
import { reloadDiscordBot } from "@/lib/discord";
import { requireAdmin } from "@/lib/auth";

export const POST = async (request: Request) => {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) {
    return unauthorized;
  }

  try {
    const result = await reloadDiscordBot();

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: result.message,
          error: result.error,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    console.error("Error reloading Discord bot:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Failed to reload Discord bot.",
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
};
