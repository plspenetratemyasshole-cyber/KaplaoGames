import { NextResponse } from "next/server";
import {
  ALL_PLAYER_RIGHTS,
  isSuperAdminEmail,
  requireWebConsoleSession,
  SUPER_ADMIN_EMAIL,
} from "@/lib/auth";
import {
  DEFAULT_NICKNAME_PRESET,
  DEFAULT_PLAYER_RIGHTS,
  isBuiltinNicknamePreset,
  normalizePlayerRights,
  PLAYER_RIGHT_OPTIONS,
} from "@/lib/player-roles";
import {
  deletePlayerAccount,
  getPlayerRole,
  listAllNicknamePresetNames,
  listPlayersWithRoles,
  upsertPlayerRole,
} from "@/lib/store";
import { deletePlayerEconomyData } from "@/lib/economy";
import { deletePlayerDuelData } from "@/lib/duels";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await requireWebConsoleSession(request);
    if (!session) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const players = await listPlayersWithRoles();

    return NextResponse.json({
      ok: true,
      players: players.map((player) => ({
        id: player.id,
        nickname: player.nickname,
        email: player.email,
        verified: player.verified,
        createdAt: player.createdAt,
        permission: player.permission,
        rights: player.rights,
      })),
      rightOptions: PLAYER_RIGHT_OPTIONS,
      defaults: {
        rights: DEFAULT_PLAYER_RIGHTS,
      },
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to load players." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const session = await requireWebConsoleSession(request);
    if (!session) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const body = await request.json();
    const email = String(body.email || "").trim().toLowerCase();
    if (!email) {
      return NextResponse.json({ error: "Email required." }, { status: 400 });
    }

    let rights = normalizePlayerRights(body.rights);
    // Root owner always keeps full access.
    if (isSuperAdminEmail(email)) {
      rights = [...ALL_PLAYER_RIGHTS];
    }

    // Preserve the player's currently equipped nicknamePreset slot unchanged.
    const existingRole = await getPlayerRole(email);
    let preservedPreset = existingRole?.nicknamePreset ?? DEFAULT_NICKNAME_PRESET;
    if (!isBuiltinNicknamePreset(preservedPreset)) {
      const allPresets = await listAllNicknamePresetNames();
      if (!allPresets.includes(preservedPreset)) {
        preservedPreset = DEFAULT_NICKNAME_PRESET;
      }
    }

    const saved = await upsertPlayerRole(email, rights, preservedPreset, session.email);

    return NextResponse.json({ ok: true, role: saved });
  } catch (error) {
    console.error(error);
    const message = error instanceof Error ? error.message : "Failed to save player role.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await requireWebConsoleSession(request);
    if (!session) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const body = await request.json();
    const email = String(body.email || "").trim().toLowerCase();
    if (!email) {
      return NextResponse.json({ error: "Email required." }, { status: 400 });
    }

    if (email === SUPER_ADMIN_EMAIL.toLowerCase()) {
      return NextResponse.json({ error: "The root owner account cannot be deleted." }, { status: 400 });
    }

    if (email === session.email.toLowerCase()) {
      return NextResponse.json({ error: "You cannot delete your own account while signed in." }, { status: 400 });
    }

    const deleted = await deletePlayerAccount(email);
    if (!deleted) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    await deletePlayerEconomyData(email);
    await deletePlayerDuelData(email);

    return NextResponse.json({ ok: true, deletedEmail: email });
  } catch (error) {
    console.error(error);
    const message = error instanceof Error ? error.message : "Failed to delete account.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
