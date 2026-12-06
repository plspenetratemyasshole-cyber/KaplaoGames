import { NextResponse } from "next/server";
import { claimSocialReward, normalizeSocialPlatform, resolveRequestSession } from "@/lib/economy";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await resolveRequestSession(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const platform = normalizeSocialPlatform(body.platform);
    if (!platform) {
      return NextResponse.json(
        { ok: false, error: "Platform must be 'discord', 'telegram', or 'youtube'." },
        { status: 400 }
      );
    }

    const result = await claimSocialReward(session.email, platform);
    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          platform,
          error: result.error || "Social reward already claimed or unavailable.",
          rewardAmount: result.rewardAmount,
          newBalance: result.newBalance,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      platform: result.platform,
      rewardAmount: result.rewardAmount,
      newBalance: result.newBalance,
    });
  } catch (error) {
    console.error("[economy/rewards/social]", error);
    const message = error instanceof Error ? error.message : "Failed to claim social reward.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
