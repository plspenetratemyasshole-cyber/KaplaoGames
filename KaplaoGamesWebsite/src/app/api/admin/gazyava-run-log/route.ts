import { NextResponse } from "next/server";
import { requireWebConsoleSession } from "@/lib/auth";
import { getGazyavaRunLog, getGazyavaRunById } from "@/lib/gazyava-leaderboard";

export const dynamic = "force-dynamic";

const ID_REGEX = /^[0-9a-fA-F-]{16,64}$/;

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
    const runId = (url.searchParams.get("runId") || "").trim();
    const scoreId = (url.searchParams.get("scoreId") || "").trim();

    if (!runId && !scoreId) {
      return NextResponse.json(
        { error: "Must specify runId or scoreId." },
        { status: 400, headers: { "Cache-Control": "no-store, private" } }
      );
    }

    let runLog = null;

    if (runId && ID_REGEX.test(runId)) {
      runLog = await getGazyavaRunById(runId);
    }

    if (!runLog && scoreId && ID_REGEX.test(scoreId)) {
      runLog = await getGazyavaRunLog(scoreId);
    }

    if (!runLog) {
      return NextResponse.json(
        { error: "No run log saved for this run or score." },
        { status: 404, headers: { "Cache-Control": "no-store, private" } }
      );
    }

    return NextResponse.json(
      { ok: true, runLog },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  } catch (error: any) {
    console.error("[admin-gazyava-run-log] GET error", error);
    return NextResponse.json(
      { error: "Failed to load run log." },
      { status: 500, headers: { "Cache-Control": "no-store, private" } }
    );
  }
}
