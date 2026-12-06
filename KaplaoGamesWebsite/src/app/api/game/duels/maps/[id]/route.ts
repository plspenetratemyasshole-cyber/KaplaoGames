import { NextResponse } from "next/server";
import { verifyGameServerSecret } from "@/lib/auth";
import { getDuelMapPayload } from "@/lib/duels";
import { createTimewebDownloadUrl, isTimewebS3Configured } from "@/lib/timeweb-s3";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyGameServerSecret(request)) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const payload = await getDuelMapPayload(id);
    if (!payload) {
      return NextResponse.json({ ok: false, error: "Map not found." }, { status: 404 });
    }

    if (payload.map.payloadType === "zip" && payload.map.archiveKey) {
      if (!isTimewebS3Configured()) {
        return NextResponse.json(
          { ok: false, error: "Timeweb S3 is not configured on this server." },
          { status: 500 }
        );
      }
      const downloadUrl = await createTimewebDownloadUrl(payload.map.archiveKey, 3600);
      return NextResponse.json({
        ok: true,
        map: payload.map,
        payloadType: "zip",
        downloadUrl,
      });
    }

    return NextResponse.json({
      ok: true,
      map: payload.map,
      payloadType: "json",
      levelJson: payload.levelJson,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to load duel map." },
      { status: 500 }
    );
  }
}
