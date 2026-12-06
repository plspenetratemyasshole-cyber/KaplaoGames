import { NextResponse } from "next/server";
import { canAccessWebConsole, requireWebConsoleSession } from "@/lib/auth";
import { resolveRequestSession } from "@/lib/economy";
import { createTimewebUploadUrl, isTimewebS3Configured } from "@/lib/timeweb-s3";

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

export async function POST(request: Request) {
  try {
    const session = await requireAdmin(request);
    if (!session) {
      return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    }

    if (!isTimewebS3Configured()) {
      return NextResponse.json(
        { ok: false, error: "Timeweb S3 is not configured on this server." },
        { status: 500 }
      );
    }

    const archiveKey = `duels/${crypto.randomUUID()}.zip`;
    const uploadUrl = await createTimewebUploadUrl(archiveKey, 3600);

    return NextResponse.json({
      ok: true,
      archiveKey,
      uploadUrl,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to create upload URL." },
      { status: 500 }
    );
  }
}
