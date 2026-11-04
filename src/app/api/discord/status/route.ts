import { NextResponse } from "next/server";
import { getDiscordBotStatus } from "@/lib/discord";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const status = await getDiscordBotStatus();
    return NextResponse.json(status);
  } catch (error) {
    return NextResponse.json(
      {
        connected: false,
        configured: false,
        reloading: false,
        message:
          error instanceof Error
            ? `Gagal memeriksa status Discord bot: ${error.message}`
            : "Gagal memeriksa status Discord bot.",
      },
      { status: 200 }
    );
  }
}