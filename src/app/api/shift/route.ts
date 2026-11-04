import { NextResponse } from "next/server";

export const GET = async () => {
  try {
    const response = await fetch("https://shift.sobatjagoan.com/api/now/css", {
      cache: "no-store",
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: "Failed to fetch shift data" },
        { status: 502 }
      );
    }

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error("Shift API fetch failed:", error);
    return NextResponse.json(
      { error: "Shift API unavailable" },
      { status: 502 }
    );
  }
};
