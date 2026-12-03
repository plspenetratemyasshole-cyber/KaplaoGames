import { NextResponse } from "next/server";
import { authSessionFromRequest } from "@/lib/auth";
import { sanitizeGazyavaNickname } from "@/lib/gazyava-leaderboard";
import { cancelRankedQueue, joinOrPollRankedQueue } from "@/lib/gazyava-pvp";

export const dynamic = "force-dynamic";

const GUEST_ID_REGEX = /^[a-zA-Z0-9_-]{6,48}$/;

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Неверный формат запроса." }, { status: 400 });
    }

    const action = String(body.action || "").trim();
    if (action !== "join" && action !== "poll" && action !== "cancel") {
      return NextResponse.json({ error: "Недопустимое действие очереди." }, { status: 400 });
    }

    const session = await authSessionFromRequest(request);
    let playerKey = "";
    let nickname = "";
    let isVerifiedAccount = false;

    if (session) {
      playerKey = "user:" + session.email.toLowerCase();
      nickname = sanitizeGazyavaNickname(session.nickname) || "Игрок";
      isVerifiedAccount = true;
    } else {
      const guestId = String(body.guestId || "").trim();
      if (!GUEST_ID_REGEX.test(guestId)) {
        return NextResponse.json({ error: "Некорректный ID гостя." }, { status: 400 });
      }
      playerKey = "guest:" + guestId;
      isVerifiedAccount = false;
      nickname = sanitizeGazyavaNickname(String(body.nickname || ""));

      if (action !== "cancel" && (nickname.length < 2 || nickname.length > 20)) {
        return NextResponse.json(
          { error: "Введи ник (от 2 до 20 символов) для ранговой дуэли!" },
          { status: 400 }
        );
      }
    }

    if (action === "cancel") {
      await cancelRankedQueue(playerKey);
      return NextResponse.json({ ok: true, cancelled: true }, { headers: { "Cache-Control": "no-store" } });
    }

    const result = await joinOrPollRankedQueue({
      action,
      playerKey,
      nickname: nickname || "Вась",
      isVerifiedAccount,
    });

    if ("error" in result) {
      return NextResponse.json(
        { error: result.error, cooldownSec: result.cooldownSec ?? 0 },
        { status: 429, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { ok: true, ...result },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: any) {
    console.error("[gazyava-pvp-queue] POST error", error);
    return NextResponse.json(
      { error: "Ошибка сервера при поиске рейтингового матча." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
