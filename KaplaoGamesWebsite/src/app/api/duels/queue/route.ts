import { NextResponse } from "next/server";
import { resolveRequestSession } from "@/lib/economy";
import { isDuelHostOnline, syncDuelQueue } from "@/lib/duels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await resolveRequestSession(request);
    if (!session) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as { action?: string };
    const action = body.action === "join" || body.action === "leave" ? body.action : "poll";

    const [result, hostStatus] = await Promise.all([
      syncDuelQueue(session.email, session.nickname || session.email.split("@")[0] || "Player", action),
      isDuelHostOnline(),
    ]);

    if (result.error) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error,
          queueStatus: result.queueStatus,
          hostOnline: hostStatus.online,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      queueStatus: result.queueStatus,
      matchId: result.matchId,
      matchStatus: result.matchStatus,
      hostIp: result.hostIp,
      hostPort: result.hostPort,
      opponentNickname: result.opponentNickname,
      matchSecret: result.matchSecret,
      searchingCount: result.searchingCount,
      hostOnline: hostStatus.online,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Queue sync failed." },
      { status: 500 }
    );
  }
}
