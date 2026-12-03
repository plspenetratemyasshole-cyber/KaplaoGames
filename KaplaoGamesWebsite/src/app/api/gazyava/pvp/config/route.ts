import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ""
  ).trim();
  const anonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ""
  ).trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  // Safety check: never expose service role key even if misconfigured
  if (!url || !anonKey || (serviceRoleKey && anonKey === serviceRoleKey)) {
    return NextResponse.json(
      { ok: true, enabled: false, reason: "SUPABASE_ANON_KEY not configured" },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const cleanUrl = url.replace(/\/+$/, "");
  const wsOrigin = cleanUrl
    .replace(/^https:\/\//i, "wss://")
    .replace(/^http:\/\//i, "ws://");

  const wsUrl = `${wsOrigin}/realtime/v1/websocket?apikey=${encodeURIComponent(anonKey)}&vsn=1.0.0`;

  return NextResponse.json(
    { ok: true, enabled: true, wsUrl, apiKey: anonKey },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
