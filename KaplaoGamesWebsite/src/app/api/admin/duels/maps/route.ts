import { NextResponse } from "next/server";
import { canAccessWebConsole, requireWebConsoleSession } from "@/lib/auth";
import { resolveRequestSession } from "@/lib/economy";
import {
  createDuelMap,
  deleteDuelMap,
  isDuelHostOnline,
  listDuelMaps,
  listRecentDuelMatchesForAdmin,
  updateDuelMap,
} from "@/lib/duels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function requireAdmin(request: Request) {
  const session = await requireWebConsoleSession(request);
  if (session) return session;
  const fallback = await resolveRequestSession(request);
  if (!fallback) return null;
  if (!(await canAccessWebConsole(fallback.email))) return null;
  return fallback;
}

export async function GET(request: Request) {
  try {
    const session = await requireAdmin(request);
    if (!session) {
      return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    }

    const [maps, hostStatus, recentMatches] = await Promise.all([
      listDuelMaps(false),
      isDuelHostOnline(),
      listRecentDuelMatchesForAdmin(20),
    ]);

    return NextResponse.json({ ok: true, maps, hostStatus, recentMatches });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to load duel admin data." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAdmin(request);
    if (!session) {
      return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      title?: string;
      description?: string;
      rank?: string;
      isActive?: boolean;
      payloadType?: "json" | "zip";
      archiveKey?: string | null;
      hasFinishTile?: boolean;
      levelJson?: string;
      sourceLevelId?: string | null;
    };

    const result = await createDuelMap({
      title: String(body.title ?? ""),
      description: body.description,
      rank: body.rank,
      isActive: body.isActive ?? true,
      payloadType: body.payloadType === "zip" ? "zip" : "json",
      archiveKey: body.archiveKey ?? null,
      hasFinishTile: body.hasFinishTile,
      levelJson: String(body.levelJson ?? ""),
      sourceLevelId: body.sourceLevelId ?? null,
      createdBy: session.email,
    });

    return NextResponse.json({
      ok: true,
      map: result.map,
      hasFinishTile: result.hasFinishTile,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to create duel map." },
      { status: 400 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireAdmin(request);
    if (!session) {
      return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      id?: string;
      title?: string;
      description?: string;
      rank?: string;
      isActive?: boolean;
      levelJson?: string;
    };

    const id = String(body.id ?? "").trim();
    if (!id) {
      return NextResponse.json({ ok: false, error: "id is required." }, { status: 400 });
    }

    const map = await updateDuelMap(id, {
      title: body.title,
      description: body.description,
      rank: body.rank,
      isActive: body.isActive,
      levelJson: body.levelJson,
    });

    return NextResponse.json({ ok: true, map });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to update duel map." },
      { status: 400 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await requireAdmin(request);
    if (!session) {
      return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    }

    const body = (await request.json().catch(() => ({}))) as { id?: string };
    const id = String(body.id ?? "").trim();
    if (!id) {
      return NextResponse.json({ ok: false, error: "id is required." }, { status: 400 });
    }

    await deleteDuelMap(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to delete duel map." },
      { status: 400 }
    );
  }
}
