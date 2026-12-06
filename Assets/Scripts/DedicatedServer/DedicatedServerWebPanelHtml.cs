namespace KaplaoGames.DedicatedServer
{
    internal static class DedicatedServerWebPanelHtml
    {
        public const string IndexHtml = @"<!DOCTYPE html>
<html lang=""en"">
<head>
<meta charset=""utf-8"" />
<meta name=""viewport"" content=""width=device-width, initial-scale=1"" />
<title>Kaplao Dedicated Server Panel</title>
<style>
  :root {
    --bg: #0B1120;
    --bg-elev: #111827;
    --card: #131C31;
    --card-2: #19233C;
    --border: #24324E;
    --text: #E2E8F0;
    --muted: #94A3B8;
    --cyan: #38BDF8;
    --cyan-dim: rgba(56, 189, 248, 0.14);
    --emerald: #10B981;
    --emerald-dim: rgba(16, 185, 129, 0.14);
    --amber: #F59E0B;
    --amber-dim: rgba(245, 158, 11, 0.14);
    --rose: #EF4444;
    --rose-dim: rgba(239, 68, 68, 0.14);
    --purple: #A78BFA;
    --purple-dim: rgba(167, 139, 250, 0.16);
    --radius: 10px;
    --font: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Inter, sans-serif;
    --mono: ui-monospace, 'Cascadia Code', Consolas, 'Courier New', monospace;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0;
    background: var(--bg);
    color: var(--text);
    font-family: var(--font);
    font-size: 14px;
    line-height: 1.45;
  }
  button, input, select {
    font-family: inherit;
    font-size: 13px;
    color: var(--text);
  }
  .app { max-width: 1360px; margin: 0 auto; padding: 18px 20px 36px; }
  .topbar {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 12px; padding: 14px 18px;
    background: linear-gradient(135deg, #111827 0%, #152238 100%);
    border: 1px solid var(--border);
    border-radius: 12px;
    margin-bottom: 16px;
  }
  .brand { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .brand-dot {
    width: 11px; height: 11px; border-radius: 50%;
    background: var(--rose); box-shadow: 0 0 10px var(--rose);
  }
  .brand-dot.online {
    background: var(--emerald); box-shadow: 0 0 12px var(--emerald);
  }
  .brand-dot.switching {
    background: var(--amber); box-shadow: 0 0 12px var(--amber);
  }
  .brand-title { font-size: 17px; font-weight: 700; letter-spacing: 0.2px; }
  .pill {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 600;
    border: 1px solid var(--border); background: var(--card-2); color: var(--muted);
  }
  .pill.online { background: var(--emerald-dim); border-color: rgba(16,185,129,0.4); color: var(--emerald); }
  .pill.offline { background: var(--rose-dim); border-color: rgba(239,68,68,0.4); color: #FCA5A5; }
  .pill.cyan { background: var(--cyan-dim); border-color: rgba(56,189,248,0.4); color: var(--cyan); }
  .pill.amber { background: var(--amber-dim); border-color: rgba(245,158,11,0.4); color: #FCD34D; }
  .pill.purple { background: var(--purple-dim); border-color: rgba(167,139,250,0.45); color: #DDD6FE; }
  .topbar-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 6px;
    padding: 7px 13px; border-radius: 8px; border: 1px solid var(--border);
    background: var(--card-2); cursor: pointer; font-weight: 600;
    transition: background 0.14s, border-color 0.14s, transform 0.06s;
  }
  .btn:hover { background: #223052; border-color: #38507E; }
  .btn:active { transform: translateY(1px); }
  .btn:disabled { opacity: 0.45; cursor: not-allowed; }
  .btn-primary { background: rgba(56,189,248,0.18); border-color: rgba(56,189,248,0.55); color: var(--cyan); }
  .btn-primary:hover { background: rgba(56,189,248,0.28); }
  .btn-success { background: rgba(16,185,129,0.18); border-color: rgba(16,185,129,0.55); color: var(--emerald); }
  .btn-success:hover { background: rgba(16,185,129,0.28); }
  .btn-danger { background: rgba(239,68,68,0.16); border-color: rgba(239,68,68,0.5); color: #FCA5A5; }
  .btn-danger:hover { background: rgba(239,68,68,0.28); }
  .btn-warn { background: rgba(245,158,11,0.16); border-color: rgba(245,158,11,0.5); color: #FCD34D; }
  .btn-sm { padding: 4px 9px; font-size: 12px; border-radius: 6px; }
  .tabs {
    display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px;
    border-bottom: 1px solid var(--border); padding-bottom: 10px;
  }
  .tab-btn {
    padding: 8px 15px; border-radius: 8px; border: 1px solid transparent;
    background: transparent; color: var(--muted); font-weight: 600; cursor: pointer;
  }
  .tab-btn:hover { color: var(--text); background: rgba(255,255,255,0.04); }
  .tab-btn.active {
    color: var(--cyan); background: var(--cyan-dim); border-color: rgba(56,189,248,0.45);
  }
  .tab-pane { display: none; }
  .tab-pane.active { display: block; }
  .grid-stats {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(185px, 1fr));
    gap: 12px; margin-bottom: 16px;
  }
  .stat-card {
    background: var(--card); border: 1px solid var(--border); border-radius: var(--radius);
    padding: 13px 15px;
  }
  .stat-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.7px; color: var(--muted); }
  .stat-val { font-size: 20px; font-weight: 700; margin-top: 4px; color: var(--text); }
  .stat-sub { font-size: 12px; color: var(--muted); margin-top: 2px; word-break: break-all; }
  .card {
    background: var(--card); border: 1px solid var(--border); border-radius: var(--radius);
    padding: 16px; margin-bottom: 16px;
  }
  .card-header {
    display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap;
    gap: 10px; margin-bottom: 12px;
  }
  .card-title { font-size: 15px; font-weight: 700; color: var(--text); }
  .row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .input, select.input {
    background: #0B1222; border: 1px solid var(--border); border-radius: 8px;
    padding: 7px 11px; outline: none; min-width: 0;
  }
  .input:focus, select.input:focus { border-color: var(--cyan); }
  table { width: 100%; border-collapse: collapse; }
  th, td {
    text-align: left; padding: 9px 10px; border-bottom: 1px solid rgba(36,50,78,0.7);
    vertical-align: middle;
  }
  th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.6px; color: var(--muted); }
  tr:hover td { background: rgba(255,255,255,0.02); }
  .mono { font-family: var(--mono); }
  .split-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 16px; }
  .form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
  .field { display: flex; flex-direction: column; gap: 5px; }
  .field label { font-size: 12px; color: var(--muted); font-weight: 600; }
  .check-field {
    display: flex; align-items: center; gap: 8px; padding: 9px 11px;
    background: #0B1222; border: 1px solid var(--border); border-radius: 8px; cursor: pointer;
  }
  .check-field input { width: 16px; height: 16px; accent-color: var(--cyan); }
  .logs-box {
    height: 440px; overflow-y: auto; background: #070B14;
    border: 1px solid var(--border); border-radius: 8px;
    padding: 10px; font-family: var(--mono); font-size: 12.5px;
  }
  .log-line {
    padding: 2px 6px; border-radius: 4px; margin-bottom: 2px;
    white-space: pre-wrap; word-break: break-word;
  }
  .log-line:hover { background: rgba(255,255,255,0.03); }
  .log-ts { color: #64748B; margin-right: 6px; }
  .log-lvl { display: inline-block; min-width: 50px; font-weight: 700; margin-right: 6px; }
  .lvl-INFO { color: #93C5FD; }
  .lvl-WARN { color: var(--amber); }
  .lvl-ERROR { color: #F87171; }
  .lvl-NET { color: var(--cyan); }
  .lvl-CHAT { color: var(--emerald); }
  .lvl-CMD { color: var(--purple); }
  .log-stack {
    margin: 3px 0 6px 20px; padding: 6px 8px; border-left: 2px solid var(--rose);
    color: #FCA5A5; font-size: 11.5px; background: rgba(239,68,68,0.07);
  }
  .filter-pill {
    padding: 4px 10px; border-radius: 999px; border: 1px solid var(--border);
    background: var(--bg-elev); color: var(--muted); font-size: 12px; font-weight: 600; cursor: pointer;
  }
  .filter-pill.active {
    background: var(--cyan-dim); border-color: var(--cyan); color: var(--cyan);
  }
  .toast-wrap {
    position: fixed; top: 16px; right: 16px; z-index: 9999;
    display: flex; flex-direction: column; gap: 8px; max-width: 380px;
  }
  .toast {
    padding: 10px 14px; border-radius: 9px; border: 1px solid var(--border);
    background: #111827; color: var(--text); box-shadow: 0 10px 25px rgba(0,0,0,0.45);
    font-size: 13px; animation: slideIn 0.16s ease-out;
  }
  .toast.ok { border-color: rgba(16,185,129,0.6); border-left: 4px solid var(--emerald); }
  .toast.err { border-color: rgba(239,68,68,0.6); border-left: 4px solid var(--rose); }
  .toast.info { border-color: rgba(56,189,248,0.6); border-left: 4px solid var(--cyan); }
  @keyframes slideIn { from { opacity: 0; transform: translateX(16px); } to { opacity: 1; transform: translateX(0); } }
  .modal-backdrop {
    position: fixed; inset: 0; background: rgba(7, 11, 20, 0.85);
    display: none; align-items: center; justify-content: center; z-index: 9990; padding: 20px;
  }
  .modal-backdrop.open { display: flex; }
  .modal {
    width: 100%; max-width: 390px; background: var(--card); border: 1px solid var(--border);
    border-radius: 12px; padding: 22px; box-shadow: 0 20px 50px rgba(0,0,0,0.55);
  }
  .muted { color: var(--muted); }
  .empty { padding: 18px; text-align: center; color: var(--muted); }
</style>
</head>
<body>
<div class=""toast-wrap"" id=""toastWrap""></div>

<div class=""modal-backdrop"" id=""loginModal"">
  <div class=""modal"">
    <div style=""font-size:17px;font-weight:700;margin-bottom:6px;"">Server Panel Authentication</div>
    <div class=""muted"" style=""margin-bottom:14px;font-size:12.5px;"">Enter the configured Web Panel password to manage the server.</div>
    <form id=""loginForm"">
      <div class=""field"" style=""margin-bottom:12px;"">
        <label for=""loginPassword"">Password</label>
        <input id=""loginPassword"" type=""password"" class=""input"" autocomplete=""current-password"" required />
      </div>
      <button type=""submit"" class=""btn btn-primary"" style=""width:100%;"">Sign In</button>
    </form>
  </div>
</div>

<div class=""app"">
  <div class=""topbar"">
    <div class=""brand"">
      <div class=""brand-dot"" id=""statusDot""></div>
      <div>
        <div class=""brand-title"" id=""hdrServerName"">Kaplao Dedicated Server</div>
        <div class=""muted"" style=""font-size:12px;"" id=""hdrSubtitle"">Connecting to server API...</div>
      </div>
      <span class=""pill offline"" id=""hdrStatusPill"">OFFLINE</span>
      <span class=""pill cyan"" id=""hdrAddrPill"" style=""display:none;cursor:pointer;"" title=""Click to copy address""></span>
    </div>
    <div class=""topbar-actions"">
      <button class=""btn btn-primary"" id=""btnQuickSave"" onclick=""saveServerNow()"">Save &amp; Backup</button>
      <button class=""btn btn-success"" id=""btnStartServer"" onclick=""startDefaultOrPrompt()"">Start Server</button>
      <button class=""btn btn-danger"" id=""btnStopServer"" onclick=""stopServer()"">Stop Server</button>
    </div>
  </div>

  <div class=""tabs"">
    <button class=""tab-btn active"" data-tab=""dashboard"">Dashboard &amp; Worlds</button>
    <button class=""tab-btn"" data-tab=""players"">Players &amp; Moderation</button>
    <button class=""tab-btn"" data-tab=""logs"">Live Logs &amp; Console</button>
    <button class=""tab-btn"" data-tab=""settings"">Settings &amp; Backups</button>
  </div>

  <!-- TAB 1: DASHBOARD & WORLDS -->
  <div class=""tab-pane active"" id=""tab-dashboard"">
    <div class=""grid-stats"">
      <div class=""stat-card"">
        <div class=""stat-label"">Active World</div>
        <div class=""stat-val"" id=""stWorld"">-</div>
        <div class=""stat-sub"" id=""stTiles"">Tiles: 0</div>
      </div>
      <div class=""stat-card"">
        <div class=""stat-label"">Players Online</div>
        <div class=""stat-val"" id=""stPlayers"">0 / 15</div>
        <div class=""stat-sub"" id=""stUptime"">Uptime: 0s</div>
      </div>
      <div class=""stat-card"">
        <div class=""stat-label"">Endpoint</div>
        <div class=""stat-val mono"" id=""stEndpoint"">:25565</div>
        <div class=""stat-sub"" id=""stTransport"">KCP (UDP)</div>
      </div>
      <div class=""stat-card"">
        <div class=""stat-label"">Performance</div>
        <div class=""stat-val"" id=""stFps"">0 FPS</div>
        <div class=""stat-sub"" id=""stMem"">Memory: 0 MB</div>
      </div>
      <div class=""stat-card"">
        <div class=""stat-label"">Level Script</div>
        <div class=""stat-val"" id=""stScript"">Stopped</div>
        <div style=""margin-top:6px;"">
          <button class=""btn btn-sm btn-primary"" id=""btnToggleScript"" onclick=""toggleScript()"">Start Script</button>
        </div>
      </div>
      <div class=""stat-card"">
        <div class=""stat-label"">AutoSave</div>
        <div class=""stat-val"" style=""font-size:15px;"" id=""stLastSave"">Never</div>
        <div class=""stat-sub"" id=""stRules"">HubOnly: OFF</div>
      </div>
    </div>

    <div class=""card"">
      <div class=""card-header"">
        <div class=""card-title"">Quick Broadcast (/say)</div>
      </div>
      <form class=""row"" onsubmit=""sendBroadcast(event)"">
        <input id=""sayInput"" class=""input"" style=""flex:1;min-width:220px;"" placeholder=""Send server announcement to all players..."" />
        <button class=""btn btn-primary"" type=""submit"">Broadcast</button>
      </form>
    </div>

    <div class=""card"">
      <div class=""card-header"">
        <div class=""card-title"">Worlds</div>
        <form class=""row"" onsubmit=""createWorld(event)"">
          <input id=""newWorldName"" class=""input"" placeholder=""New world name..."" />
          <button class=""btn btn-success"" type=""submit"">+ Create World</button>
          <button class=""btn"" type=""button"" onclick=""loadWorlds()"">Refresh</button>
        </form>
      </div>
      <div style=""overflow-x:auto;"">
        <table>
          <thead>
            <tr>
              <th>World Name</th>
              <th>Last Played (UTC)</th>
              <th>Backups</th>
              <th>Status</th>
              <th style=""text-align:right;"">Actions</th>
            </tr>
          </thead>
          <tbody id=""worldsBody"">
            <tr><td colspan=""5"" class=""empty"">Loading worlds...</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>

  <!-- TAB 2: PLAYERS & MODERATION -->
  <div class=""tab-pane"" id=""tab-players"">
    <div class=""card"">
      <div class=""card-header"">
        <div class=""card-title"">Connected Players (<span id=""plCount"">0</span>)</div>
        <button class=""btn btn-sm"" onclick=""loadPlayers()"">Refresh</button>
      </div>
      <div style=""overflow-x:auto;"">
        <table>
          <thead>
            <tr>
              <th>NetId</th>
              <th>Player</th>
              <th>Role</th>
              <th>Privileges</th>
              <th>IP</th>
              <th>Ping</th>
              <th style=""text-align:right;"">Moderation</th>
            </tr>
          </thead>
          <tbody id=""playersBody"">
            <tr><td colspan=""7"" class=""empty"">No players connected.</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class=""split-2"">
      <div class=""card"">
        <div class=""card-header"">
          <div class=""card-title"">Banned Nicknames</div>
        </div>
        <div id=""bannedIdsList""><div class=""empty"">No banned nicknames.</div></div>
      </div>
      <div class=""card"">
        <div class=""card-header"">
          <div class=""card-title"">Banned IPs</div>
        </div>
        <div id=""bannedIpsList""><div class=""empty"">No banned IPs.</div></div>
      </div>
    </div>
  </div>

  <!-- TAB 3: LIVE LOGS & CONSOLE -->
  <div class=""tab-pane"" id=""tab-logs"">
    <div class=""card"">
      <div class=""card-header"">
        <div class=""row"" id=""logFilters"">
          <button class=""filter-pill active"" data-lvl=""ALL"">ALL</button>
          <button class=""filter-pill"" data-lvl=""INFO"">INFO</button>
          <button class=""filter-pill"" data-lvl=""WARN"">WARN</button>
          <button class=""filter-pill"" data-lvl=""ERROR"">ERROR</button>
          <button class=""filter-pill"" data-lvl=""NET"">NET</button>
          <button class=""filter-pill"" data-lvl=""CHAT"">CHAT</button>
          <button class=""filter-pill"" data-lvl=""CMD"">CMD</button>
        </div>
        <div class=""row"">
          <input id=""logSearch"" class=""input"" placeholder=""Filter text..."" oninput=""renderLogs()"" />
          <label class=""check-field"" style=""padding:5px 9px;"">
            <input type=""checkbox"" id=""chkAutoScroll"" checked />
            <span style=""font-size:12px;"">Auto-scroll</span>
          </label>
          <button class=""btn btn-sm"" onclick=""clearLocalLogs()"">Clear View</button>
        </div>
      </div>

      <div class=""logs-box"" id=""logsBox""></div>

      <form class=""row"" style=""margin-top:10px;"" onsubmit=""sendConsoleCommand(event)"">
        <input id=""consoleInput"" class=""input mono"" style=""flex:1;"" placeholder=""Type command (e.g. /help, /say Hi, /players, /save)..."" autocomplete=""off"" />
        <button class=""btn btn-primary"" type=""submit"">Execute</button>
      </form>
      <div class=""row"" style=""margin-top:8px;"">
        <span class=""muted"" style=""font-size:12px;"">Quick:</span>
        <button class=""btn btn-sm"" onclick=""runQuickCmd('/help')"">/help</button>
        <button class=""btn btn-sm"" onclick=""runQuickCmd('/players')"">/players</button>
        <button class=""btn btn-sm"" onclick=""runQuickCmd('/save')"">/save</button>
        <button class=""btn btn-sm"" onclick=""runQuickCmd('/script status')"">/script status</button>
      </div>
    </div>
  </div>

  <!-- TAB 4: SETTINGS & BACKUPS -->
  <div class=""tab-pane"" id=""tab-settings"">
    <div class=""card"">
      <div class=""card-header"">
        <div class=""card-title"">Server Configuration (server_config.json)</div>
        <div class=""row"">
          <button class=""btn"" onclick=""loadConfig()"">Reload</button>
          <button class=""btn btn-primary"" onclick=""saveConfig()"">Save Settings</button>
        </div>
      </div>
      <div class=""form-grid"">
        <div class=""field"">
          <label>Server Name</label>
          <input id=""cfgServerName"" class=""input"" />
        </div>
        <div class=""field"">
          <label>Default World Name</label>
          <input id=""cfgWorldName"" class=""input"" />
        </div>
        <div class=""field"">
          <label>Public Address Hint (e.g. playit.gg)</label>
          <input id=""cfgPublicHint"" class=""input"" placeholder=""my-tunnel.gl.at.ply.gg:12345"" />
        </div>
        <div class=""field"">
          <label>Game Port (restart server to apply)</label>
          <input id=""cfgPort"" type=""number"" min=""1"" max=""65535"" class=""input"" />
        </div>
        <div class=""field"">
          <label>Transport (restart server to apply)</label>
          <select id=""cfgTransport"" class=""input"">
            <option value=""kcp"">KCP (UDP)</option>
            <option value=""tcp"">Telepathy (TCP - playit.gg)</option>
          </select>
        </div>
        <div class=""field"">
          <label>Max Players (1-100)</label>
          <input id=""cfgMaxPlayers"" type=""number"" min=""1"" max=""100"" class=""input"" />
        </div>
        <div class=""field"">
          <label>Target Tick Rate (FPS)</label>
          <input id=""cfgTickRate"" type=""number"" min=""10"" max=""120"" class=""input"" />
        </div>
        <div class=""field"">
          <label>AutoSave Interval (minutes)</label>
          <input id=""cfgSaveInterval"" type=""number"" min=""1"" max=""1440"" class=""input"" />
        </div>
        <div class=""field"">
          <label>Max Backups per World</label>
          <input id=""cfgMaxBackups"" type=""number"" min=""1"" max=""200"" class=""input"" />
        </div>
        <div class=""field"">
          <label>Admin Nicknames (comma-separated)</label>
          <input id=""cfgAdmins"" class=""input"" placeholder=""Admin1, Admin2"" />
        </div>
        <div class=""field"">
          <label>Web Panel Bind Host (restart app)</label>
          <input id=""cfgWebHost"" class=""input"" />
        </div>
        <div class=""field"">
          <label>Web Panel Port (restart app)</label>
          <input id=""cfgWebPort"" type=""number"" min=""1"" max=""65535"" class=""input"" />
        </div>
        <div class=""field"">
          <label>New Web Panel Password (leave empty to keep)</label>
          <input id=""cfgWebPass"" type=""password"" class=""input"" placeholder=""Leave blank to keep current"" />
        </div>
        <div class=""field"">
          <label>Game Server Secret (leave empty to keep / use Catalog)</label>
          <input id=""cfgGameSecret"" type=""password"" class=""input"" placeholder=""X-Kaplao-Game-Secret"" />
        </div>
        <div class=""field"">
          <label>Website URL Override (optional, e.g. http://localhost:3000)</label>
          <input id=""cfgWebsiteUrl"" class=""input"" placeholder=""Leave blank to use Catalog URL"" />
        </div>
        <div class=""field"">
          <label>Playtime Reward (KC)</label>
          <input id=""cfgPlaytimeCoins"" type=""number"" min=""0"" max=""500"" class=""input"" />
        </div>
        <div class=""field"">
          <label>Playtime Interval (minutes)</label>
          <input id=""cfgPlaytimeInterval"" type=""number"" min=""1"" max=""1440"" class=""input"" />
        </div>
        <div class=""field"">
          <label>Max .ks Script KC / Player / Hour</label>
          <input id=""cfgMaxScriptCoins"" type=""number"" min=""0"" max=""10000"" class=""input"" />
        </div>
      </div>
      <div class=""form-grid"" style=""margin-top:12px;"">
        <label class=""check-field""><input type=""checkbox"" id=""cfgAutoStart"" /><span>Auto-start world on launch</span></label>
        <label class=""check-field""><input type=""checkbox"" id=""cfgAutoSave"" /><span>Enable AutoSave</span></label>
        <label class=""check-field""><input type=""checkbox"" id=""cfgHubOnly"" /><span>Hub-Only Mode (Runners only)</span></label>
        <label class=""check-field""><input type=""checkbox"" id=""cfgAllowKaplao"" /><span>Allow Kaplao for Admins</span></label>
        <label class=""check-field""><input type=""checkbox"" id=""cfgAutoScript"" /><span>Auto-start Scripts/main.ks</span></label>
        <label class=""check-field""><input type=""checkbox"" id=""cfgModChat"" /><span>Moderate Chat by Default</span></label>
        <label class=""check-field""><input type=""checkbox"" id=""cfgRunnersInteract"" /><span>Runners Can Interact Default</span></label>
        <label class=""check-field""><input type=""checkbox"" id=""cfgEconomyEnabled"" /><span>Enable KapCoins Rewards (Playtime &amp; .ks)</span></label>
        <label class=""check-field""><input type=""checkbox"" id=""cfgTradingEnabled"" /><span>Enable P2P Player Trading</span></label>
      </div>
    </div>

    <div class=""card"">
      <div class=""card-header"">
        <div class=""card-title"">World Backups</div>
        <div class=""row"">
          <select id=""backupWorldSelect"" class=""input"" onchange=""loadBackups()""></select>
          <button class=""btn btn-sm"" onclick=""loadBackups()"">Refresh Backups</button>
          <button class=""btn btn-sm btn-primary"" onclick=""saveServerNow()"">Create Backup Now</button>
        </div>
      </div>
      <div style=""overflow-x:auto;"">
        <table>
          <thead>
            <tr>
              <th>Archive File</th>
              <th>Size</th>
              <th>Created (UTC)</th>
              <th style=""text-align:right;"">Action</th>
            </tr>
          </thead>
          <tbody id=""backupsBody"">
            <tr><td colspan=""4"" class=""empty"">Select a world to view backups.</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</div>

<script>
const state = {
  token: sessionStorage.getItem('kaplao_srv_token') || '',
  activeTab: 'dashboard',
  status: null,
  worlds: [],
  logs: [],
  lastLogId: 0,
  logFilter: 'ALL',
  cmdHistory: [],
  cmdHistoryIdx: -1,
  authBlocked: false
};

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/""/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toast(msg, kind = 'info') {
  const wrap = document.getElementById('toastWrap');
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 4200);
}

async function api(url, method = 'GET', body = null) {
  const headers = { 'Accept': 'application/json' };
  if (state.token) headers['X-Server-Token'] = state.token;
  if (body !== null) headers['Content-Type'] = 'application/json';
  const res = await fetch(url, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined
  });
  if (res.status === 401) {
    showLoginModal();
    throw new Error('Authentication required');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || ('HTTP ' + res.status));
  }
  return data;
}

function showLoginModal() {
  state.authBlocked = true;
  document.getElementById('loginModal').classList.add('open');
}

function hideLoginModal() {
  state.authBlocked = false;
  document.getElementById('loginModal').classList.remove('open');
}

document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pw = document.getElementById('loginPassword').value;
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: pw })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Invalid password');
    state.token = pw;
    sessionStorage.setItem('kaplao_srv_token', pw);
    hideLoginModal();
    toast('Signed in', 'ok');
    refreshAll();
  } catch (err) {
    toast(err.message, 'err');
  }
});

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    switchTab(tab);
  });
});

function switchTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.tab-pane').forEach(p => p.classList.toggle('active', p.id === 'tab-' + tab));
  if (tab === 'dashboard') { loadStatus(); loadWorlds(); }
  else if (tab === 'players') { loadPlayers(); }
  else if (tab === 'logs') { pollLogs(); }
  else if (tab === 'settings') { loadConfig(); loadWorlds().then(loadBackups); }
}

document.querySelectorAll('#logFilters .filter-pill').forEach(btn => {
  btn.addEventListener('click', () => {
    state.logFilter = btn.dataset.lvl;
    document.querySelectorAll('#logFilters .filter-pill').forEach(b => b.classList.toggle('active', b === btn));
    renderLogs();
  });
});

function formatUptime(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return h + 'h ' + m + 'm ' + s + 's';
  if (m > 0) return m + 'm ' + s + 's';
  return s + 's';
}

function formatUtc(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

function formatBytes(b) {
  if (!b) return '0 B';
  if (b < 1024) return b + ' B';
  if (b < 1048576) return (b / 1024).toFixed(1) + ' KB';
  return (b / 1048576).toFixed(2) + ' MB';
}

async function loadStatus() {
  if (state.authBlocked) return;
  try {
    const s = await api('/api/status');
    state.status = s;
    document.getElementById('hdrServerName').textContent = s.serverName || 'Kaplao Dedicated Server';
    const dot = document.getElementById('statusDot');
    const pill = document.getElementById('hdrStatusPill');
    dot.className = 'brand-dot ' + (s.switching ? 'switching' : (s.running ? 'online' : ''));
    pill.className = 'pill ' + (s.switching ? 'amber' : (s.running ? 'online' : 'offline'));
    pill.textContent = s.switching ? 'SWITCHING' : (s.running ? 'ONLINE' : 'STANDBY');

    const addrPill = document.getElementById('hdrAddrPill');
    const hint = s.publicAddressHint || ('127.0.0.1:' + s.port);
    addrPill.style.display = 'inline-flex';
    addrPill.textContent = hint;
    addrPill.onclick = () => {
      if (navigator.clipboard) navigator.clipboard.writeText(hint);
      toast('Copied address: ' + hint, 'info');
    };

    document.getElementById('hdrSubtitle').textContent = s.running
      ? ('World: ' + (s.worldName || '-') + ' • Port ' + s.port + ' (' + (s.transport || 'kcp').toUpperCase() + ')')
      : ('Server stopped • Select or start a world below');

    document.getElementById('btnStartServer').disabled = s.running || s.switching;
    document.getElementById('btnStopServer').disabled = !s.running;
    document.getElementById('btnQuickSave').disabled = !s.running;

    document.getElementById('stWorld').textContent = s.worldName || 'None';
    document.getElementById('stTiles').textContent = 'Tiles: ' + (s.tileCount || 0);
    document.getElementById('stPlayers').textContent = (s.playersCount || 0) + ' / ' + (s.maxPlayers || 15);
    document.getElementById('stUptime').textContent = 'Uptime: ' + formatUptime(s.uptimeSeconds);
    document.getElementById('stEndpoint').textContent = ':' + s.port;
    document.getElementById('stTransport').textContent = (s.transport || 'kcp').toLowerCase() === 'tcp' ? 'Telepathy (TCP)' : 'KCP (UDP)';
    document.getElementById('stFps').textContent = (s.fps || 0).toFixed(1) + ' FPS';
    document.getElementById('stMem').textContent = 'RAM: ' + (s.memoryMb || 0).toFixed(1) + ' MB';
    document.getElementById('stScript').textContent = s.scriptRunning ? 'Running' : 'Stopped';
    const btnScr = document.getElementById('btnToggleScript');
    btnScr.disabled = !s.running;
    btnScr.textContent = s.scriptRunning ? 'Stop Script' : 'Start Script';
    btnScr.className = 'btn btn-sm ' + (s.scriptRunning ? 'btn-danger' : 'btn-primary');
    document.getElementById('stLastSave').textContent = s.lastAutoSaveUtc ? formatUtc(s.lastAutoSaveUtc) : 'Not saved yet';
    document.getElementById('stRules').textContent = 'HubOnly: ' + (s.hubOnlyMode ? 'ON' : 'OFF') + ' • ChatMod: ' + (s.moderateChat ? 'ON' : 'OFF');
  } catch (err) {
    // Silent on polling unless auth
  }
}

async function loadWorlds() {
  if (state.authBlocked) return;
  try {
    const res = await api('/api/worlds');
    state.worlds = res.worlds || [];
    const body = document.getElementById('worldsBody');
    const sel = document.getElementById('backupWorldSelect');
    const prevSel = sel.value;
    sel.innerHTML = '';

    if (state.worlds.length === 0) {
      body.innerHTML = '<tr><td colspan=""5"" class=""empty"">No worlds found. Create one above!</td></tr>';
      return;
    }

    body.innerHTML = state.worlds.map(w => {
      const opt = document.createElement('option');
      opt.value = w.name;
      opt.textContent = w.name + ' (' + w.backupsCount + ' backups)';
      sel.appendChild(opt);

      const badge = w.isActive
        ? '<span class=""pill online"">ACTIVE</span>'
        : '<span class=""pill"">Idle</span>';
      const btnText = (state.status && state.status.running)
        ? (w.isActive ? 'Running' : 'Switch To')
        : 'Start World';
      const disabled = w.isActive && state.status && state.status.running ? 'disabled' : '';
      return '<tr>' +
        '<td><strong>' + escapeHtml(w.name) + '</strong></td>' +
        '<td class=""muted"">' + escapeHtml(formatUtc(w.lastPlayedUtc)) + '</td>' +
        '<td>' + w.backupsCount + '</td>' +
        '<td>' + badge + '</td>' +
        '<td style=""text-align:right;"">' +
          '<button class=""btn btn-sm btn-primary"" ' + disabled + ' data-act=""start-world"" data-world=""' + escapeHtml(w.name) + '"">' + btnText + '</button> ' +
          '<button class=""btn btn-sm"" data-act=""open-backups"" data-world=""' + escapeHtml(w.name) + '"">Backups</button>' +
        '</td>' +
      '</tr>';
    }).join('');

    if (prevSel && state.worlds.some(w => w.name === prevSel)) sel.value = prevSel;
    else if (res.activeWorld && state.worlds.some(w => w.name === res.activeWorld)) sel.value = res.activeWorld;
  } catch (err) {
    toast('Failed to load worlds: ' + err.message, 'err');
  }
}

function openBackupsFor(worldName) {
  switchTab('settings');
  const sel = document.getElementById('backupWorldSelect');
  sel.value = worldName;
  loadBackups();
}

async function createWorld(e) {
  e.preventDefault();
  const input = document.getElementById('newWorldName');
  const name = input.value.trim();
  if (!name) return;
  try {
    await api('/api/worlds/create', 'POST', { name });
    input.value = '';
    toast('World created: ' + name, 'ok');
    await loadWorlds();
  } catch (err) {
    toast(err.message, 'err');
  }
}

async function startWorld(worldName) {
  try {
    await api('/api/server/start', 'POST', { worldName });
    toast('Starting world: ' + worldName, 'ok');
    setTimeout(() => { loadStatus(); loadWorlds(); }, 350);
  } catch (err) {
    toast(err.message, 'err');
  }
}

async function startDefaultOrPrompt() {
  const cfgName = state.status && state.status.worldName ? state.status.worldName : '';
  const target = cfgName || (state.worlds[0] && state.worlds[0].name) || '';
  if (!target) {
    toast('Create or select a world first.', 'err');
    return;
  }
  await startWorld(target);
}

async function stopServer() {
  try {
    await api('/api/server/stop', 'POST', {});
    toast('Server stopped & world saved.', 'info');
    setTimeout(() => { loadStatus(); loadWorlds(); loadPlayers(); }, 350);
  } catch (err) {
    toast(err.message, 'err');
  }
}

async function saveServerNow() {
  try {
    await api('/api/server/save', 'POST', {});
    toast('World saved & backup created.', 'ok');
    loadStatus();
    loadWorlds();
  } catch (err) {
    toast(err.message, 'err');
  }
}

async function toggleScript() {
  const cmd = state.status && state.status.scriptRunning ? '/script stop' : '/script start';
  try {
    const res = await api('/api/console', 'POST', { command: cmd });
    toast(res.output || 'Done', 'ok');
    loadStatus();
  } catch (err) {
    toast(err.message, 'err');
  }
}

async function sendBroadcast(e) {
  e.preventDefault();
  const input = document.getElementById('sayInput');
  const text = input.value.trim();
  if (!text) return;
  try {
    await api('/api/console', 'POST', { command: '/say ' + text });
    input.value = '';
    toast('Announcement sent.', 'ok');
  } catch (err) {
    toast(err.message, 'err');
  }
}

async function loadPlayers() {
  if (state.authBlocked) return;
  try {
    const res = await api('/api/players');
    const players = res.players || [];
    document.getElementById('plCount').textContent = players.length;
    const body = document.getElementById('playersBody');

    if (players.length === 0) {
      body.innerHTML = '<tr><td colspan=""7"" class=""empty"">No players online.</td></tr>';
    } else {
      body.innerHTML = players.map(p => {
        const roleBadge = p.role === 'Kaplao'
          ? '<span class=""pill purple"">Kaplao</span>'
          : '<span class=""pill online"">Runner</span>';
        const privs = [
          p.isAdmin ? '<span class=""pill cyan"">Admin</span>' : '',
          p.isModerator ? '<span class=""pill amber"">Mod</span>' : ''
        ].filter(Boolean).join(' ') || '<span class=""muted"">-</span>';

        return '<tr>' +
          '<td class=""mono muted"">#' + p.netId + '</td>' +
          '<td><strong>' + escapeHtml(p.displayName) + '</strong></td>' +
          '<td>' + roleBadge + '</td>' +
          '<td>' + privs + '</td>' +
          '<td class=""mono"">' + escapeHtml(p.ip || '-') + '</td>' +
          '<td>' + (p.pingMs || 0) + ' ms</td>' +
          '<td style=""text-align:right;white-space:nowrap;"">' +
            '<button class=""btn btn-sm btn-success"" data-act=""give-coins"" data-netid=""' + p.netId + '"" data-nick=""' + escapeHtml(p.displayName) + '"">+KC</button> ' +
            '<button class=""btn btn-sm btn-primary"" data-act=""player-act"" data-pact=""toggle_kaplao"" data-netid=""' + p.netId + '"">Kaplao</button> ' +
            '<button class=""btn btn-sm btn-warn"" data-act=""player-act"" data-pact=""toggle_mod"" data-netid=""' + p.netId + '"">Mod</button> ' +
            '<button class=""btn btn-sm"" data-act=""player-act"" data-pact=""kick"" data-netid=""' + p.netId + '"">Kick</button> ' +
            '<button class=""btn btn-sm btn-danger"" data-act=""player-act"" data-pact=""ban"" data-netid=""' + p.netId + '"">Ban</button> ' +
            '<button class=""btn btn-sm btn-danger"" data-act=""player-act"" data-pact=""banip"" data-netid=""' + p.netId + '"">Ban IP</button>' +
          '</td>' +
        '</tr>';
      }).join('');
    }

    const bIds = res.bannedIds || [];
    document.getElementById('bannedIdsList').innerHTML = bIds.length === 0
      ? '<div class=""empty"">No banned nicknames.</div>'
      : bIds.map(id =>
          '<div class=""row"" style=""justify-content:space-between;padding:6px 0;border-bottom:1px solid rgba(36,50,78,0.5);"">' +
          '<span>' + escapeHtml(id) + '</span>' +
          '<button class=""btn btn-sm"" data-act=""unban"" data-unban-act=""unban"" data-target=""' + escapeHtml(id) + '"">Unban</button></div>'
        ).join('');

    const bIps = res.bannedIps || [];
    document.getElementById('bannedIpsList').innerHTML = bIps.length === 0
      ? '<div class=""empty"">No banned IPs.</div>'
      : bIps.map(ip =>
          '<div class=""row"" style=""justify-content:space-between;padding:6px 0;border-bottom:1px solid rgba(36,50,78,0.5);"">' +
          '<span class=""mono"">' + escapeHtml(ip) + '</span>' +
          '<button class=""btn btn-sm"" data-act=""unban"" data-unban-act=""unbanip"" data-target=""' + escapeHtml(ip) + '"">Unban IP</button></div>'
        ).join('');
  } catch (err) {
    // Silent on polling
  }
}

async function playerAction(action, netId) {
  try {
    const res = await api('/api/players/action', 'POST', { action, netId });
    toast(res.message || 'Action applied', 'ok');
    loadPlayers();
  } catch (err) {
    toast(err.message, 'err');
  }
}

async function giveCoinsPrompt(netId, nick) {
  const raw = prompt('Give KapCoins (KC) to ' + nick + ':', '50');
  if (raw === null) return;
  const amount = parseInt(raw.trim(), 10);
  if (!Number.isFinite(amount) || amount <= 0) {
    toast('Enter a positive whole number of KC.', 'err');
    return;
  }
  const reason = prompt('Reason (optional):', 'Web Panel reward') || 'Web Panel reward';
  try {
    const res = await api('/api/players/action', 'POST', {
      action: 'give_coins',
      netId,
      amount,
      reason
    });
    toast(res.message || ('Sent ' + amount + ' KC to ' + nick), 'ok');
  } catch (err) {
    toast(err.message, 'err');
  }
}

async function unbanTarget(action, target) {
  try {
    const res = await api('/api/players/action', 'POST', { action, target });
    toast(res.message || 'Unbanned', 'ok');
    loadPlayers();
  } catch (err) {
    toast(err.message, 'err');
  }
}

async function pollLogs() {
  if (state.authBlocked) return;
  try {
    const res = await api('/api/logs?afterId=' + state.lastLogId + '&limit=250');
    const entries = res.entries || [];
    if (entries.length > 0) {
      for (const e of entries) {
        state.logs.push(e);
        if (e.id > state.lastLogId) state.lastLogId = e.id;
      }
      if (state.logs.length > 1000) {
        state.logs = state.logs.slice(state.logs.length - 1000);
      }
      renderLogs();
    } else if (res.latestId && state.lastLogId === 0) {
      state.lastLogId = res.latestId;
    }
  } catch (err) {
    // Ignore polling errors
  }
}

function clearLocalLogs() {
  state.logs = [];
  renderLogs();
}

function renderLogs() {
  const box = document.getElementById('logsBox');
  const q = (document.getElementById('logSearch').value || '').toLowerCase();
  const lvl = state.logFilter;
  const filtered = state.logs.filter(e => {
    if (lvl !== 'ALL' && e.level !== lvl) return false;
    if (q && !(e.message || '').toLowerCase().includes(q)) return false;
    return true;
  });

  box.innerHTML = filtered.map(e => {
    const ts = e.timestampUtc ? e.timestampUtc.slice(11, 19) : '';
    const stack = e.stackTrace ? '<div class=""log-stack"">' + escapeHtml(e.stackTrace) + '</div>' : '';
    return '<div class=""log-line"">' +
      '<span class=""log-ts"">[' + escapeHtml(ts) + ']</span>' +
      '<span class=""log-lvl lvl-' + escapeHtml(e.level) + '"">[' + escapeHtml(e.level) + ']</span>' +
      '<span>' + escapeHtml(e.message) + '</span>' +
      stack +
    '</div>';
  }).join('');

  if (document.getElementById('chkAutoScroll').checked) {
    box.scrollTop = box.scrollHeight;
  }
}

const consoleInput = document.getElementById('consoleInput');
consoleInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (state.cmdHistory.length === 0) return;
    if (state.cmdHistoryIdx < state.cmdHistory.length - 1) state.cmdHistoryIdx++;
    consoleInput.value = state.cmdHistory[state.cmdHistory.length - 1 - state.cmdHistoryIdx];
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (state.cmdHistoryIdx <= 0) {
      state.cmdHistoryIdx = -1;
      consoleInput.value = '';
    } else {
      state.cmdHistoryIdx--;
      consoleInput.value = state.cmdHistory[state.cmdHistory.length - 1 - state.cmdHistoryIdx];
    }
  }
});

async function runQuickCmd(cmd) {
  consoleInput.value = cmd;
  await executeConsoleString(cmd);
}

async function sendConsoleCommand(e) {
  e.preventDefault();
  const cmd = consoleInput.value.trim();
  if (!cmd) return;
  state.cmdHistory.push(cmd);
  if (state.cmdHistory.length > 50) state.cmdHistory.shift();
  state.cmdHistoryIdx = -1;
  consoleInput.value = '';
  await executeConsoleString(cmd);
}

async function executeConsoleString(cmd) {
  try {
    const res = await api('/api/console', 'POST', { command: cmd });
    if (res.output) toast(res.output.split('\n')[0], 'info');
    await pollLogs();
    await loadStatus();
  } catch (err) {
    toast(err.message, 'err');
  }
}

async function loadConfig() {
  if (state.authBlocked) return;
  try {
    const res = await api('/api/config');
    const c = res.config || {};
    document.getElementById('cfgServerName').value = c.serverName || '';
    document.getElementById('cfgWorldName').value = c.worldName || '';
    document.getElementById('cfgPublicHint').value = c.publicAddressHint || '';
    document.getElementById('cfgPort').value = c.port || 25565;
    document.getElementById('cfgTransport').value = (c.transport || 'kcp').toLowerCase();
    document.getElementById('cfgMaxPlayers').value = c.maxPlayers || 15;
    document.getElementById('cfgTickRate').value = c.targetTickRate || 30;
    document.getElementById('cfgSaveInterval').value = c.autoSaveIntervalMinutes || 5;
    document.getElementById('cfgMaxBackups').value = c.maxBackups || 10;
    document.getElementById('cfgAdmins').value = (c.adminNicknames || []).join(', ');
    document.getElementById('cfgWebHost').value = c.webPanelBindHost || '127.0.0.1';
    document.getElementById('cfgWebPort').value = c.webPanelPort || 8080;
    document.getElementById('cfgWebPass').value = '';
    document.getElementById('cfgGameSecret').value = '';
    document.getElementById('cfgWebsiteUrl').value = c.websiteUrl || '';
    document.getElementById('cfgPlaytimeCoins').value = c.playtimeRewardCoins != null ? c.playtimeRewardCoins : 10;
    document.getElementById('cfgPlaytimeInterval').value = c.playtimeRewardIntervalMinutes != null ? c.playtimeRewardIntervalMinutes : 10;
    document.getElementById('cfgMaxScriptCoins').value = c.maxScriptCoinsPerPlayerPerHour != null ? c.maxScriptCoinsPerPlayerPerHour : 100;
    document.getElementById('cfgAutoStart').checked = !!c.autoStartServer;
    document.getElementById('cfgAutoSave').checked = !!c.autoSaveEnabled;
    document.getElementById('cfgHubOnly').checked = !!c.hubOnlyMode;
    document.getElementById('cfgAllowKaplao').checked = !!c.allowKaplaoForAdmins;
    document.getElementById('cfgAutoScript').checked = !!c.autoStartWorldScript;
    document.getElementById('cfgModChat').checked = !!c.moderateChatDefault;
    document.getElementById('cfgRunnersInteract').checked = !!c.runnersCanInteractDefault;
    document.getElementById('cfgEconomyEnabled').checked = c.economyRewardsEnabled !== false;
    document.getElementById('cfgTradingEnabled').checked = c.tradingEnabled !== false;
  } catch (err) {
    toast('Failed to load config: ' + err.message, 'err');
  }
}

async function saveConfig() {
  const adminsRaw = document.getElementById('cfgAdmins').value || '';
  const payload = {
    serverName: document.getElementById('cfgServerName').value,
    worldName: document.getElementById('cfgWorldName').value,
    publicAddressHint: document.getElementById('cfgPublicHint').value,
    port: parseInt(document.getElementById('cfgPort').value || '25565', 10),
    transport: document.getElementById('cfgTransport').value,
    maxPlayers: parseInt(document.getElementById('cfgMaxPlayers').value || '15', 10),
    targetTickRate: parseInt(document.getElementById('cfgTickRate').value || '30', 10),
    autoSaveIntervalMinutes: parseInt(document.getElementById('cfgSaveInterval').value || '5', 10),
    maxBackups: parseInt(document.getElementById('cfgMaxBackups').value || '10', 10),
    adminNicknames: adminsRaw.split(',').map(x => x.trim()).filter(Boolean),
    webPanelBindHost: document.getElementById('cfgWebHost').value,
    webPanelPort: parseInt(document.getElementById('cfgWebPort').value || '8080', 10),
    webPanelPassword: document.getElementById('cfgWebPass').value,
    gameServerSecret: document.getElementById('cfgGameSecret').value,
    websiteUrl: document.getElementById('cfgWebsiteUrl').value,
    playtimeRewardCoins: parseInt(document.getElementById('cfgPlaytimeCoins').value || '10', 10),
    playtimeRewardIntervalMinutes: parseInt(document.getElementById('cfgPlaytimeInterval').value || '10', 10),
    maxScriptCoinsPerPlayerPerHour: parseInt(document.getElementById('cfgMaxScriptCoins').value || '100', 10),
    autoStartServer: document.getElementById('cfgAutoStart').checked,
    autoSaveEnabled: document.getElementById('cfgAutoSave').checked,
    hubOnlyMode: document.getElementById('cfgHubOnly').checked,
    allowKaplaoForAdmins: document.getElementById('cfgAllowKaplao').checked,
    autoStartWorldScript: document.getElementById('cfgAutoScript').checked,
    moderateChatDefault: document.getElementById('cfgModChat').checked,
    runnersCanInteractDefault: document.getElementById('cfgRunnersInteract').checked,
    economyRewardsEnabled: document.getElementById('cfgEconomyEnabled').checked,
    tradingEnabled: document.getElementById('cfgTradingEnabled').checked
  };

  try {
    const res = await api('/api/config', 'POST', payload);
    if (payload.webPanelPassword) {
      state.token = payload.webPanelPassword;
      sessionStorage.setItem('kaplao_srv_token', state.token);
    }
    toast(res.message || 'Settings saved to server_config.json', 'ok');
    loadStatus();
  } catch (err) {
    toast(err.message, 'err');
  }
}

async function loadBackups() {
  if (state.authBlocked) return;
  const world = document.getElementById('backupWorldSelect').value;
  const body = document.getElementById('backupsBody');
  if (!world) {
    body.innerHTML = '<tr><td colspan=""4"" class=""empty"">Select a world.</td></tr>';
    return;
  }
  try {
    const res = await api('/api/backups?world=' + encodeURIComponent(world));
    const list = res.backups || [];
    if (list.length === 0) {
      body.innerHTML = '<tr><td colspan=""4"" class=""empty"">No backups yet for this world.</td></tr>';
      return;
    }
    body.innerHTML = list.map(b =>
      '<tr>' +
        '<td class=""mono"">' + escapeHtml(b.fileName) + '</td>' +
        '<td>' + formatBytes(b.sizeBytes) + '</td>' +
        '<td class=""muted"">' + escapeHtml(formatUtc(b.createdUtc)) + '</td>' +
        '<td style=""text-align:right;"">' +
          '<button class=""btn btn-sm btn-warn"" data-act=""restore-backup"" data-world=""' + escapeHtml(world) + '"" data-file=""' + escapeHtml(b.fileName) + '"">Restore</button>' +
        '</td>' +
      '</tr>'
    ).join('');
  } catch (err) {
    toast('Failed to load backups: ' + err.message, 'err');
  }
}

async function restoreBackup(worldName, fileName) {
  if (!confirm('Restore backup ' + fileName + ' for world ' + worldName + '? Current unsaved changes will be overwritten.')) return;
  try {
    await api('/api/backups/restore', 'POST', { worldName, fileName });
    toast('Backup restored: ' + fileName, 'ok');
    loadStatus();
  } catch (err) {
    toast(err.message, 'err');
  }
}

async function refreshAll() {
  try {
    const auth = await fetch('/api/auth/check', {
      headers: state.token ? { 'X-Server-Token': state.token } : {}
    }).then(r => r.json());
    if (auth.authRequired && !auth.authenticated) {
      showLoginModal();
      return;
    }
    hideLoginModal();
    await Promise.all([loadStatus(), loadWorlds(), loadPlayers(), pollLogs()]);
  } catch (err) {
    // Retry on next poll
  }
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === 'start-world') startWorld(btn.dataset.world);
  else if (act === 'open-backups') openBackupsFor(btn.dataset.world);
  else if (act === 'player-act') playerAction(btn.dataset.pact, parseInt(btn.dataset.netid, 10));
  else if (act === 'give-coins') giveCoinsPrompt(parseInt(btn.dataset.netid, 10), btn.dataset.nick || '');
  else if (act === 'unban') unbanTarget(btn.dataset.unbanAct, btn.dataset.target);
  else if (act === 'restore-backup') restoreBackup(btn.dataset.world, btn.dataset.file);
});

refreshAll();
setInterval(pollLogs, 800);
setInterval(() => {
  loadStatus();
  if (state.activeTab === 'players') loadPlayers();
}, 2000);
</script>
</body>
</html>";
    }
}
