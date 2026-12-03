import { NextResponse } from "next/server";
import { authSessionFromRequest } from "@/lib/auth";
import { sanitizeGazyavaNickname } from "@/lib/gazyava-leaderboard";
import { getPublicPlayerProfile } from "@/lib/gazyava-pvp";

export const dynamic = "force-dynamic";

const GUEST_ID_REGEX = /^[a-zA-Z0-9_-]{6,48}$/;
const PROFILE_ID_REGEX = /^p_[a-f0-9]{16}$/;

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const profileIdParam = (url.searchParams.get("profileId") || "").trim();
    const isMe = url.searchParams.get("me") === "1";

    if (profileIdParam) {
      if (!PROFILE_ID_REGEX.test(profileIdParam)) {
        return NextResponse.json({ error: "Некорректный ID профиля." }, { status: 400 });
      }
      const profile = await getPublicPlayerProfile(profileIdParam);
      if (!profile) {
        return NextResponse.json({ error: "Профиль игрока не найден." }, { status: 404 });
      }
      return NextResponse.json({ ok: true, profile }, { headers: { "Cache-Control": "no-store" } });
    }

    if (isMe) {
      const session = await authSessionFromRequest(request);
      if (session) {
        const playerKey = "user:" + session.email.toLowerCase();
        const profile = await getPublicPlayerProfile(playerKey, {
          nickname: session.nickname,
          isVerifiedAccount: true,
        });
        return NextResponse.json({ ok: true, profile }, { headers: { "Cache-Control": "no-store" } });
      }

      const guestId = (url.searchParams.get("guestId") || "").trim();
      if (!GUEST_ID_REGEX.test(guestId)) {
        return NextResponse.json({ error: "Некорректный ID гостя." }, { status: 400 });
      }
      const nickParam = sanitizeGazyavaNickname(url.searchParams.get("nickname") || "");
      const playerKey = "guest:" + guestId;
      const profile = await getPublicPlayerProfile(playerKey, {
        nickname: nickParam || "Гость",
        isVerifiedAccount: false,
      });
      return NextResponse.json({ ok: true, profile }, { headers: { "Cache-Control": "no-store" } });
    }

    return NextResponse.json({ error: "Укажи profileId или me=1." }, { status: 400 });
  } catch (error: any) {
    console.error("[gazyava-profile] GET error", error);
    return NextResponse.json(
      { error: "Не удалось загрузить профиль игрока." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
