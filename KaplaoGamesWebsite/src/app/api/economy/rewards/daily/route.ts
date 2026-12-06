import { NextResponse } from "next/server";
import { claimDailyReward, resolveRequestSession } from "@/lib/economy";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await resolveRequestSession(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const result = await claimDailyReward(session.email);
    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error || "Daily reward unavailable.",
          rewardAmount: result.rewardAmount,
          newBalance: result.newBalance,
          streak: result.streak,
          nextClaimAt: result.nextClaimAt,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      rewardAmount: result.rewardAmount,
      newBalance: result.newBalance,
      streak: result.streak,
      nextClaimAt: result.nextClaimAt,
    });
  } catch (error) {
    console.error("[economy/rewards/daily]", error);
    const message = error instanceof Error ? error.message : "Failed to claim daily reward.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
