import { NextResponse } from "next/server";
import { requireWebConsoleSession } from "@/lib/auth";
import {
  listAllGazyavaRuns,
  deleteGazyavaRun,
  clearGazyavaRuns,
  deleteGazyavaScore,
  type GazyavaAnyMode,
} from "@/lib/gazyava-leaderboard";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await requireWebConsoleSession(request);
  if (!session) {
    return NextResponse.json(
      { error: "Forbidden." },
      { status: 403, headers: { "Cache-Control": "no-store, private" } }
    );
  }

  try {
    const url = new URL(request.url);
    const rawMode = (url.searchParams.get("mode") || "all").trim();
    const mode: "all" | GazyavaAnyMode =
      rawMode === "classic" || rawMode === "hardcore" || rawMode === "tutorial"
        ? rawMode
        : "all";

    const rawAudit = (url.searchParams.get("audit") || "all").trim();
    const audit: "all" | "suspicious" | "active" =
      rawAudit === "suspicious" || rawAudit === "active" ? rawAudit : "all";

    const rawLimit = Number(url.searchParams.get("limit"));
    const limit = Math.min(Math.max(isNaN(rawLimit) ? 200 : rawLimit, 1), 500);

    const runs = await listAllGazyavaRuns({ mode, audit, limit });

    return NextResponse.json(
      { ok: true, runs },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  } catch (error: any) {
    console.error("[admin-gazyava-runs] GET error", error);
    return NextResponse.json(
      { error: error?.message || "Failed to load runs." },
      { status: 500, headers: { "Cache-Control": "no-store, private" } }
    );
  }
}

export async function DELETE(request: Request) {
  const session = await requireWebConsoleSession(request);
  if (!session) {
    return NextResponse.json(
      { error: "Forbidden." },
      { status: 403, headers: { "Cache-Control": "no-store, private" } }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid JSON body." },
        { status: 400, headers: { "Cache-Control": "no-store, private" } }
      );
    }

    const action = String(body.action || "").trim();

    if (action === "remove_from_board") {
      const scoreId = String(body.scoreId || "").trim();
      if (!scoreId) {
        return NextResponse.json(
          { error: "scoreId required for remove_from_board." },
          { status: 400, headers: { "Cache-Control": "no-store, private" } }
        );
      }
      const ok = await deleteGazyavaScore(scoreId);
      return NextResponse.json(
        { ok, action: "remove_from_board" },
        { headers: { "Cache-Control": "no-store, private" } }
      );
    }

    if (action === "delete_run") {
      const runId = String(body.runId || "").trim();
      if (!runId) {
        return NextResponse.json(
          { error: "runId required for delete_run." },
          { status: 400, headers: { "Cache-Control": "no-store, private" } }
        );
      }
      const alsoRemoveFromBoard = Boolean(body.alsoRemoveFromBoard);
      const ok = await deleteGazyavaRun(runId, alsoRemoveFromBoard);
      return NextResponse.json(
        { ok, action: "delete_run" },
        { headers: { "Cache-Control": "no-store, private" } }
      );
    }

    if (action === "clear_runs") {
      const rawMode = String(body.mode || "all").trim();
      const mode: "all" | GazyavaAnyMode =
        rawMode === "classic" || rawMode === "hardcore" || rawMode === "tutorial"
          ? rawMode
          : "all";
      const clearedCount = await clearGazyavaRuns(mode);
      return NextResponse.json(
        { ok: true, action: "clear_runs", clearedCount },
        { headers: { "Cache-Control": "no-store, private" } }
      );
    }

    return NextResponse.json(
      { error: "Invalid action. Supported: remove_from_board, delete_run, clear_runs." },
      { status: 400, headers: { "Cache-Control": "no-store, private" } }
    );
  } catch (error: any) {
    console.error("[admin-gazyava-runs] DELETE error", error);
    return NextResponse.json(
      { error: error?.message || "Failed to process delete action." },
      { status: 500, headers: { "Cache-Control": "no-store, private" } }
    );
  }
}
