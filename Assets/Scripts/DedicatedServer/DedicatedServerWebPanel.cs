using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using KaplaoGames.Network;
using KaplaoGames.Server;
using KaplaoGames.Shared;
using Mirror;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace KaplaoGames.DedicatedServer
{
    [DisallowMultipleComponent]
    public sealed class DedicatedServerWebPanel : MonoBehaviour
    {
        const int MaxPortRetries = 5;
        const string AuthCookieName = "kaplao_server_token";

        public static DedicatedServerWebPanel Instance { get; private set; }

        public bool IsListening { get; private set; }
        public string BoundUrl { get; private set; } = string.Empty;

        HttpListener listener;
        CancellationTokenSource cts;
        Thread acceptThread;
        float smoothedFps;
        bool openUiHandled;

        void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(this);
                return;
            }

            Instance = this;
        }

        void Update()
        {
            float dt = Time.unscaledDeltaTime;
            if (dt > 0.0001f)
            {
                float instant = 1f / dt;
                smoothedFps = smoothedFps <= 0f ? instant : Mathf.Lerp(smoothedFps, instant, 0.15f);
            }
        }

        void OnDestroy()
        {
            StopServer();
            if (Instance == this)
                Instance = null;
        }

        public bool StartServer(DedicatedServerConfig config)
        {
            StopServer();

            if (config == null || !config.webPanelEnabled)
                return false;

            string rawHost = string.IsNullOrWhiteSpace(config.webPanelBindHost) ? "127.0.0.1" : config.webPanelBindHost.Trim();
            ushort basePort = config.webPanelPort == 0 ? (ushort)8080 : config.webPanelPort;

            for (int attempt = 0; attempt <= MaxPortRetries; attempt++)
            {
                int candidatePort = basePort + attempt;
                if (candidatePort > 65535)
                    break;

                if (TryBindListener(rawHost, (ushort)candidatePort, out HttpListener created, out string boundPrefix, out string error))
                {
                    listener = created;
                    cts = new CancellationTokenSource();
                    IsListening = true;
                    BoundUrl = BuildBrowseUrl(rawHost, (ushort)candidatePort, boundPrefix);

                    acceptThread = new Thread(() => AcceptLoop(cts.Token))
                    {
                        IsBackground = true,
                        Name = "DedicatedServerWebPanel"
                    };
                    acceptThread.Start();

                    DedicatedServerLogBuffer.LogInfo($"Web Panel listening at {BoundUrl}");
                    TryOpenBrowserIfRequested();
                    return true;
                }

                if (attempt == MaxPortRetries)
                {
                    DedicatedServerLogBuffer.LogWarn(
                        $"Failed to start Web Panel on {rawHost}:{basePort}..{candidatePort}: {error}");
                }
            }

            return false;
        }

        static bool TryBindListener(
            string rawHost,
            ushort port,
            out HttpListener created,
            out string boundPrefix,
            out string error)
        {
            created = null;
            boundPrefix = string.Empty;
            error = null;

            bool wildcard = rawHost == "0.0.0.0" || rawHost == "*" || rawHost == "+";
            var prefixesToTry = new List<string>(2);
            if (wildcard)
            {
                prefixesToTry.Add($"http://+:{port}/");
                prefixesToTry.Add($"http://127.0.0.1:{port}/");
            }
            else
            {
                prefixesToTry.Add($"http://{rawHost}:{port}/");
            }

            for (int i = 0; i < prefixesToTry.Count; i++)
            {
                string prefix = prefixesToTry[i];
                var candidate = new HttpListener();
                try
                {
                    candidate.Prefixes.Add(prefix);
                    candidate.Start();
                    created = candidate;
                    boundPrefix = prefix;
                    if (wildcard && i > 0)
                    {
                        DedicatedServerLogBuffer.LogWarn(
                            $"Could not bind wildcard '{prefixesToTry[0]}' (admin/URLACL may be required); fell back to '{prefix}'.");
                    }
                    return true;
                }
                catch (Exception ex)
                {
                    error = ex.Message;
                    try { candidate.Close(); } catch { /* ignore */ }
                }
            }

            return false;
        }

        static string BuildBrowseUrl(string rawHost, ushort port, string boundPrefix)
        {
            if (boundPrefix.StartsWith("http://+:", StringComparison.OrdinalIgnoreCase) ||
                rawHost == "0.0.0.0" || rawHost == "*" || rawHost == "+")
            {
                return $"http://127.0.0.1:{port}/";
            }

            return $"http://{rawHost}:{port}/";
        }

        void TryOpenBrowserIfRequested()
        {
            if (openUiHandled || string.IsNullOrEmpty(BoundUrl))
                return;

            if (!DedicatedServerConfig.HasCommandLineFlag("--open-ui") &&
                !DedicatedServerConfig.HasCommandLineFlag("-open-ui"))
                return;

            openUiHandled = true;
            try
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = BoundUrl,
                    UseShellExecute = true
                });
            }
            catch (Exception ex)
            {
                DedicatedServerLogBuffer.LogWarn($"Could not auto-open browser: {ex.Message}");
            }
        }

        public void StopServer()
        {
            IsListening = false;

            try { cts?.Cancel(); } catch { /* ignore */ }

            if (listener != null)
            {
                try { listener.Stop(); } catch { /* ignore */ }
                try { listener.Close(); } catch { /* ignore */ }
                listener = null;
            }

            try { cts?.Dispose(); } catch { /* ignore */ }
            cts = null;
            acceptThread = null;
        }

        void AcceptLoop(CancellationToken token)
        {
            while (!token.IsCancellationRequested && listener != null && listener.IsListening)
            {
                HttpListenerContext ctx;
                try
                {
                    ctx = listener.GetContext();
                }
                catch (HttpListenerException)
                {
                    break;
                }
                catch (ObjectDisposedException)
                {
                    break;
                }
                catch (Exception ex)
                {
                    if (!token.IsCancellationRequested)
                        DedicatedServerLogBuffer.LogWarn($"WebPanel accept error: {ex.Message}");
                    continue;
                }

                ThreadPool.QueueUserWorkItem(_ => _ = HandleContextAsync(ctx));
            }
        }

        async Task HandleContextAsync(HttpListenerContext ctx)
        {
            HttpListenerRequest req = ctx.Request;
            HttpListenerResponse res = ctx.Response;

            try
            {
                string path = req.Url != null ? req.Url.AbsolutePath : "/";
                string method = req.HttpMethod?.ToUpperInvariant() ?? "GET";

                if (method == "GET" && (path == "/" || path == "/index.html"))
                {
                    WriteTextResponse(res, 200, "text/html; charset=utf-8", DedicatedServerWebPanelHtml.IndexHtml);
                    return;
                }

                if (method == "GET" && path == "/api/auth/check")
                {
                    bool required = HasPasswordConfigured();
                    bool authed = !required || IsAuthorized(req);
                    WriteJsonResponse(res, 200, new { ok = true, authRequired = required, authenticated = authed });
                    return;
                }

                if (method == "POST" && path == "/api/auth/login")
                {
                    string rawBody = await ReadBodyAsync(req);
                    JObject body = ParseJsonObject(rawBody);
                    string candidate = body["password"]?.Value<string>() ?? string.Empty;
                    string expected = GetConfiguredPassword();

                    if (string.IsNullOrEmpty(expected) || string.Equals(candidate, expected, StringComparison.Ordinal))
                    {
                        if (!string.IsNullOrEmpty(expected))
                        {
                            string encoded = Uri.EscapeDataString(expected);
                            res.Headers.Add("Set-Cookie", $"{AuthCookieName}={encoded}; Path=/; SameSite=Lax");
                        }
                        WriteJsonResponse(res, 200, new { ok = true });
                    }
                    else
                    {
                        WriteJsonResponse(res, 401, new { ok = false, error = "Invalid password." });
                    }
                    return;
                }

                if (HasPasswordConfigured() && !IsAuthorized(req))
                {
                    WriteJsonResponse(res, 401, new { ok = false, error = "Unauthorized" });
                    return;
                }

                if (method == "GET" && path == "/api/logs")
                {
                    long afterId = 0;
                    int limit = 250;
                    long.TryParse(req.QueryString["afterId"], out afterId);
                    if (int.TryParse(req.QueryString["limit"], out int parsedLimit) && parsedLimit > 0)
                        limit = Mathf.Clamp(parsedLimit, 1, 1000);

                    List<DedicatedServerLogEntry> entries = DedicatedServerLogBuffer.GetEntriesSince(afterId, limit);
                    WriteJsonResponse(res, 200, new
                    {
                        ok = true,
                        latestId = DedicatedServerLogBuffer.LatestId,
                        entries
                    });
                    return;
                }

                DedicatedServerMainThreadDispatcher dispatcher = DedicatedServerMainThreadDispatcher.Instance;
                if (dispatcher == null || dispatcher.IsShuttingDown)
                {
                    WriteJsonResponse(res, 503, new { ok = false, error = "Server main thread dispatcher unavailable." });
                    return;
                }

                string requestBody = method == "POST" ? await ReadBodyAsync(req) : string.Empty;
                RouteResponse routed = await dispatcher.RunOnMainThreadAsync(() =>
                    RouteMainThreadApi(method, path, req.QueryString, requestBody));

                if (routed != null)
                {
                    WriteJsonResponse(res, routed.StatusCode, routed.Body);
                }
                else
                {
                    WriteJsonResponse(res, 500, new { ok = false, error = "Unexpected route payload." });
                }
            }
            catch (Exception ex)
            {
                try
                {
                    WriteJsonResponse(res, 500, new { ok = false, error = ex.Message });
                }
                catch
                {
                    // Connection already closed.
                }
            }
            finally
            {
                try { res.Close(); } catch { /* ignore */ }
            }
        }

        sealed class RouteResponse
        {
            public int StatusCode;
            public object Body;
        }

        RouteResponse RouteMainThreadApi(
            string method,
            string path,
            System.Collections.Specialized.NameValueCollection query,
            string rawBody)
        {
            DedicatedServerRuntime runtime = DedicatedServerRuntime.Instance;
            if (runtime == null)
            {
                return new RouteResponse
                {
                    StatusCode = 500,
                    Body = new { ok = false, error = "DedicatedServerRuntime is not ready." }
                };
            }

            if (method == "GET" && path == "/api/status")
            {
                DedicatedServerConfig cfg = runtime.ActiveConfig ?? new DedicatedServerConfig();
                double memMb = Math.Round(Process.GetCurrentProcess().WorkingSet64 / (1024.0 * 1024.0), 1);
                int playersCount = CountOnlinePlayers();
                bool scriptRunning = LevelSessionServer.Instance != null && LevelSessionServer.Instance.ScriptRunning;
                int tileCount = LevelGridServer.Instance != null ? LevelGridServer.Instance.TileCount : 0;
                bool moderateChat = LevelSessionServer.Instance != null
                    ? LevelSessionServer.Instance.ModerateChatEnabled
                    : cfg.moderateChatDefault;
                bool runnersInteract = LevelSessionServer.Instance != null
                    ? LevelSessionServer.Instance.RunnersCanInteract
                    : cfg.runnersCanInteractDefault;

                return new RouteResponse
                {
                    StatusCode = 200,
                    Body = new
                    {
                        ok = true,
                        serverName = cfg.serverName,
                        running = runtime.IsServerRunning,
                        switching = runtime.IsSwitchingWorld,
                        worldName = !string.IsNullOrEmpty(runtime.ActiveWorldName) ? runtime.ActiveWorldName : cfg.worldName,
                        uptimeSeconds = runtime.UptimeSeconds,
                        playersCount,
                        maxPlayers = cfg.maxPlayers,
                        fps = Math.Round(smoothedFps, 1),
                        memoryMb = memMb,
                        port = cfg.port,
                        transport = cfg.transport,
                        scriptRunning,
                        hubOnlyMode = cfg.hubOnlyMode,
                        moderateChat,
                        runnersCanInteract = runnersInteract,
                        tileCount,
                        publicAddressHint = cfg.publicAddressHint,
                        lastAutoSaveUtc = DedicatedServerAutoSave.Instance != null ? DedicatedServerAutoSave.Instance.LastAutoSaveUtc : string.Empty,
                        webUrl = BoundUrl
                    }
                };
            }

            if (method == "GET" && path == "/api/worlds")
            {
                IReadOnlyList<WorldListItem> worlds = WorldSaveService.ListWorldsWithMetadata();
                string active = runtime.ActiveWorldName;
                var items = new List<object>(worlds.Count);
                for (int i = 0; i < worlds.Count; i++)
                {
                    WorldListItem w = worlds[i];
                    bool isActive = !string.IsNullOrEmpty(active) &&
                                    string.Equals(w.Name, active, StringComparison.OrdinalIgnoreCase);
                    items.Add(new
                    {
                        name = w.Name,
                        createdUtc = new DateTime(w.CreatedUtcTicks, DateTimeKind.Utc).ToString("O"),
                        lastPlayedUtc = new DateTime(w.LastPlayedUtcTicks, DateTimeKind.Utc).ToString("O"),
                        backupsCount = DedicatedServerAutoSave.CountBackups(w.Name),
                        isActive
                    });
                }

                return new RouteResponse
                {
                    StatusCode = 200,
                    Body = new { ok = true, activeWorld = active, worlds = items }
                };
            }

            if (method == "POST" && path == "/api/worlds/create")
            {
                JObject body = ParseJsonObject(rawBody);
                string name = body["name"]?.Value<string>() ?? string.Empty;
                if (!WorldSaveService.TryCreateWorld(name, out string err))
                {
                    return new RouteResponse { StatusCode = 400, Body = new { ok = false, error = err } };
                }

                string sanitized = WorldSaveService.SanitizeWorldName(name);
                DedicatedServerLogBuffer.LogInfo($"Created world '{sanitized}' via Web Panel.");
                return new RouteResponse { StatusCode = 200, Body = new { ok = true, name = sanitized } };
            }

            if (method == "POST" && path == "/api/server/start")
            {
                JObject body = ParseJsonObject(rawBody);
                string worldName = body["worldName"]?.Value<string>();
                if (string.IsNullOrWhiteSpace(worldName))
                    worldName = runtime.ActiveConfig?.worldName;

                if (string.IsNullOrWhiteSpace(worldName))
                    return new RouteResponse { StatusCode = 400, Body = new { ok = false, error = "worldName is required." } };

                bool ok = runtime.IsServerRunning
                    ? runtime.SwitchWorld(worldName, out string err)
                    : runtime.StartWorldServer(worldName, out err);

                return ok
                    ? new RouteResponse { StatusCode = 200, Body = new { ok = true, worldName = WorldSaveService.SanitizeWorldName(worldName) } }
                    : new RouteResponse { StatusCode = 400, Body = new { ok = false, error = err } };
            }

            if (method == "POST" && path == "/api/server/stop")
            {
                if (!runtime.IsServerRunning)
                    return new RouteResponse { StatusCode = 400, Body = new { ok = false, error = "Server is not running." } };

                runtime.StopWorldServer(saveFirst: true);
                return new RouteResponse { StatusCode = 200, Body = new { ok = true } };
            }

            if (method == "POST" && path == "/api/server/save")
            {
                if (DedicatedServerAutoSave.Instance == null)
                    return new RouteResponse { StatusCode = 500, Body = new { ok = false, error = "AutoSave component unavailable." } };

                if (!DedicatedServerAutoSave.Instance.SaveNow(createBackup: true, out string err, preserveRunningScript: true))
                    return new RouteResponse { StatusCode = 400, Body = new { ok = false, error = err } };

                return new RouteResponse
                {
                    StatusCode = 200,
                    Body = new { ok = true, lastAutoSaveUtc = DedicatedServerAutoSave.Instance.LastAutoSaveUtc }
                };
            }

            if (method == "GET" && path == "/api/backups")
            {
                string world = query["world"];
                if (string.IsNullOrWhiteSpace(world))
                    world = runtime.ActiveWorldName;

                IReadOnlyList<DedicatedServerAutoSave.BackupInfo> backups = DedicatedServerAutoSave.Instance != null
                    ? DedicatedServerAutoSave.Instance.ListBackups(world)
                    : Array.Empty<DedicatedServerAutoSave.BackupInfo>();

                return new RouteResponse
                {
                    StatusCode = 200,
                    Body = new { ok = true, world = WorldSaveService.SanitizeWorldName(world), backups }
                };
            }

            if (method == "POST" && path == "/api/backups/restore")
            {
                JObject body = ParseJsonObject(rawBody);
                string worldName = body["worldName"]?.Value<string>() ?? string.Empty;
                string fileName = body["fileName"]?.Value<string>() ?? string.Empty;

                if (DedicatedServerAutoSave.Instance == null)
                    return new RouteResponse { StatusCode = 500, Body = new { ok = false, error = "AutoSave unavailable." } };

                if (!DedicatedServerAutoSave.Instance.RestoreBackup(worldName, fileName, out string err))
                    return new RouteResponse { StatusCode = 400, Body = new { ok = false, error = err } };

                return new RouteResponse { StatusCode = 200, Body = new { ok = true } };
            }

            if (method == "GET" && path == "/api/config")
            {
                DedicatedServerConfig copy = (runtime.ActiveConfig ?? new DedicatedServerConfig()).Clone();
                copy.webPanelPassword = string.Empty; // Never echo secret back on GET.
                copy.gameServerSecret = string.Empty;
                return new RouteResponse
                {
                    StatusCode = 200,
                    Body = new
                    {
                        ok = true,
                        hasPassword = HasPasswordConfigured(),
                        hasGameServerSecret = DedicatedServerEconomyService.Instance != null &&
                                              !string.IsNullOrWhiteSpace(DedicatedServerEconomyService.Instance.ResolveGameServerSecret()),
                        config = copy
                    }
                };
            }

            if (method == "POST" && path == "/api/config")
            {
                JObject body = ParseJsonObject(rawBody);
                DedicatedServerConfig current = runtime.ActiveConfig ?? new DedicatedServerConfig();
                DedicatedServerConfig next = current.Clone();

                if (body.TryGetValue("serverName", out JToken tServerName)) next.serverName = tServerName.Value<string>() ?? next.serverName;
                if (body.TryGetValue("worldName", out JToken tWorldName)) next.worldName = tWorldName.Value<string>() ?? next.worldName;
                if (body.TryGetValue("autoStartServer", out JToken tAutoStart)) next.autoStartServer = tAutoStart.Value<bool>();
                if (body.TryGetValue("port", out JToken tPort)) next.port = (ushort)Mathf.Clamp(tPort.Value<int>(), 1, 65535);
                if (body.TryGetValue("transport", out JToken tTransport)) next.transport = tTransport.Value<string>() ?? next.transport;
                if (body.TryGetValue("maxPlayers", out JToken tMaxPlayers)) next.maxPlayers = tMaxPlayers.Value<int>();
                if (body.TryGetValue("targetTickRate", out JToken tTickRate)) next.targetTickRate = tTickRate.Value<int>();
                if (body.TryGetValue("autoSaveEnabled", out JToken tAutoSave)) next.autoSaveEnabled = tAutoSave.Value<bool>();
                if (body.TryGetValue("autoSaveIntervalMinutes", out JToken tInterval)) next.autoSaveIntervalMinutes = tInterval.Value<int>();
                if (body.TryGetValue("maxBackups", out JToken tMaxBackups)) next.maxBackups = tMaxBackups.Value<int>();
                if (body.TryGetValue("hubOnlyMode", out JToken tHubOnly)) next.hubOnlyMode = tHubOnly.Value<bool>();
                if (body.TryGetValue("allowKaplaoForAdmins", out JToken tAllowKaplao)) next.allowKaplaoForAdmins = tAllowKaplao.Value<bool>();
                if (body.TryGetValue("autoStartWorldScript", out JToken tAutoScript)) next.autoStartWorldScript = tAutoScript.Value<bool>();
                if (body.TryGetValue("moderateChatDefault", out JToken tModChat)) next.moderateChatDefault = tModChat.Value<bool>();
                if (body.TryGetValue("runnersCanInteractDefault", out JToken tInteract)) next.runnersCanInteractDefault = tInteract.Value<bool>();
                if (body.TryGetValue("publicAddressHint", out JToken tHint)) next.publicAddressHint = tHint.Value<string>() ?? string.Empty;
                if (body.TryGetValue("webPanelBindHost", out JToken tWebHost)) next.webPanelBindHost = tWebHost.Value<string>() ?? next.webPanelBindHost;
                if (body.TryGetValue("webPanelPort", out JToken tWebPort)) next.webPanelPort = (ushort)Mathf.Clamp(tWebPort.Value<int>(), 1, 65535);

                if (body.TryGetValue("adminNicknames", out JToken tAdmins) && tAdmins is JArray arr)
                {
                    var list = new List<string>(arr.Count);
                    for (int i = 0; i < arr.Count; i++)
                    {
                        string nick = arr[i]?.Value<string>();
                        if (!string.IsNullOrWhiteSpace(nick))
                            list.Add(nick.Trim());
                    }
                    next.adminNicknames = list.ToArray();
                }

                if (body.TryGetValue("webPanelPassword", out JToken tWebPass))
                {
                    string newPass = tWebPass.Value<string>();
                    if (!string.IsNullOrEmpty(newPass))
                        next.webPanelPassword = newPass;
                }

                if (body.TryGetValue("gameServerSecret", out JToken tGameSecret))
                {
                    string newSecret = tGameSecret.Value<string>();
                    if (!string.IsNullOrEmpty(newSecret))
                        next.gameServerSecret = newSecret.Trim();
                }

                if (body.TryGetValue("websiteUrl", out JToken tWebsiteUrl))
                    next.websiteUrl = tWebsiteUrl.Type == JTokenType.Null ? string.Empty : (tWebsiteUrl.Value<string>() ?? string.Empty);

                if (body.TryGetValue("economyRewardsEnabled", out JToken tEconEnabled) && tEconEnabled.Type != JTokenType.Null)
                    next.economyRewardsEnabled = tEconEnabled.Value<bool>();
                if (body.TryGetValue("playtimeRewardCoins", out JToken tPlayCoins) && tPlayCoins.Type != JTokenType.Null)
                    next.playtimeRewardCoins = Mathf.Clamp(tPlayCoins.Value<int>(), 0, 500);
                if (body.TryGetValue("playtimeRewardIntervalMinutes", out JToken tPlayInt) && tPlayInt.Type != JTokenType.Null)
                    next.playtimeRewardIntervalMinutes = Mathf.Clamp(tPlayInt.Value<int>(), 1, 1440);
                if (body.TryGetValue("maxScriptCoinsPerPlayerPerHour", out JToken tMaxScript) && tMaxScript.Type != JTokenType.Null)
                    next.maxScriptCoinsPerPlayerPerHour = Mathf.Clamp(tMaxScript.Value<int>(), 0, 10000);
                if (body.TryGetValue("tradingEnabled", out JToken tTradeEnabled) && tTradeEnabled.Type != JTokenType.Null)
                    next.tradingEnabled = tTradeEnabled.Value<bool>();

                bool netRestartNeeded = current.port != next.port ||
                                        !string.Equals(current.transport, next.transport, StringComparison.OrdinalIgnoreCase);

                if (!runtime.ApplyRuntimeConfig(next, saveToDisk: true, out string err))
                    return new RouteResponse { StatusCode = 400, Body = new { ok = false, error = err } };

                string msg = netRestartNeeded && runtime.IsServerRunning
                    ? "Saved server_config.json (restart server to apply new port/transport)."
                    : "Saved server_config.json.";
                DedicatedServerLogBuffer.LogInfo(msg);
                return new RouteResponse { StatusCode = 200, Body = new { ok = true, message = msg } };
            }

            if (method == "GET" && path == "/api/players")
            {
                var players = new List<object>();
                if (NetworkServer.active)
                {
                    foreach (var kv in NetworkServer.spawned)
                    {
                        if (kv.Value == null || !kv.Value.TryGetComponent(out NetworkPlayer np))
                            continue;

                        string ip = np.connectionToClient != null
                            ? LevelSessionServer.NormalizeIp(np.connectionToClient.address)
                            : "local";
                        int pingMs = np.connectionToClient != null
                            ? Mathf.RoundToInt((float)(np.connectionToClient.rtt * 1000.0))
                            : 0;

                        players.Add(new
                        {
                            netId = np.netId,
                            displayName = np.displayName,
                            role = np.role.ToString(),
                            isAdmin = np.isAdmin,
                            isModerator = np.isModerator,
                            isVerified = !string.IsNullOrWhiteSpace(np.accountEmail),
                            ip,
                            pingMs
                        });
                    }
                }

                string[] bannedIds = LevelSessionServer.Instance != null
                    ? ToSortedArray(LevelSessionServer.Instance.BannedIds)
                    : Array.Empty<string>();
                string[] bannedIps = LevelSessionServer.Instance != null
                    ? ToSortedArray(LevelSessionServer.Instance.BannedIps)
                    : Array.Empty<string>();

                return new RouteResponse
                {
                    StatusCode = 200,
                    Body = new { ok = true, players, bannedIds, bannedIps }
                };
            }

            if (method == "POST" && path == "/api/players/action")
            {
                JObject body = ParseJsonObject(rawBody);
                string action = (body["action"]?.Value<string>() ?? string.Empty).Trim().ToLowerInvariant();
                uint netId = body["netId"] != null && body["netId"].Type != JTokenType.Null ? body["netId"].Value<uint>() : 0u;
                string targetStr = body["target"]?.Value<string>() ?? string.Empty;
                int? amount = null;
                if (body.TryGetValue("amount", out JToken amountToken) && amountToken != null && amountToken.Type != JTokenType.Null)
                {
                    if (!int.TryParse(amountToken.ToString(), out int parsedAmount))
                    {
                        return new RouteResponse
                        {
                            StatusCode = 400,
                            Body = new { ok = false, error = "Amount must be a valid integer between 1 and 10000 KC." }
                        };
                    }
                    amount = parsedAmount;
                }
                string reason = body["reason"]?.Value<string>() ?? string.Empty;

                return HandlePlayerAction(action, netId, targetStr, amount, reason);
            }

            if (method == "POST" && path == "/api/console")
            {
                JObject body = ParseJsonObject(rawBody);
                string command = body["command"]?.Value<string>() ?? string.Empty;
                string output = DedicatedServerCommands.Execute(command);
                return new RouteResponse { StatusCode = 200, Body = new { ok = true, output } };
            }

            return new RouteResponse { StatusCode = 404, Body = new { ok = false, error = "Endpoint not found." } };
        }

        static RouteResponse HandlePlayerAction(string action, uint netId, string targetStr, int? amount = null, string reason = "")
        {
            if (!NetworkServer.active || LevelSessionServer.Instance == null)
                return new RouteResponse { StatusCode = 400, Body = new { ok = false, error = "Server is not running." } };

            if (action == "unban")
            {
                if (string.IsNullOrWhiteSpace(targetStr))
                    return new RouteResponse { StatusCode = 400, Body = new { ok = false, error = "Target nickname required." } };
                LevelSessionServer.Instance.ServerUnbanByDisplayName(targetStr);
                return new RouteResponse { StatusCode = 200, Body = new { ok = true, message = $"Unbanned '{targetStr}'." } };
            }

            if (action == "unbanip")
            {
                if (string.IsNullOrWhiteSpace(targetStr))
                    return new RouteResponse { StatusCode = 400, Body = new { ok = false, error = "Target IP required." } };
                LevelSessionServer.Instance.ServerUnbanIp(targetStr);
                return new RouteResponse { StatusCode = 200, Body = new { ok = true, message = $"Unbanned IP '{targetStr}'." } };
            }

            NetworkPlayer target = null;
            if (netId > 0 && NetworkServer.spawned.TryGetValue(netId, out NetworkIdentity identity) && identity != null)
                identity.TryGetComponent(out target);

            if (target == null && !string.IsNullOrWhiteSpace(targetStr))
                target = DedicatedServerCommands.FindPlayerByNickname(targetStr);

            if (target == null)
                return new RouteResponse { StatusCode = 404, Body = new { ok = false, error = "Player not found." } };

            switch (action)
            {
                case "kick":
                    target.connectionToClient?.Disconnect();
                    return new RouteResponse { StatusCode = 200, Body = new { ok = true, message = $"Kicked '{target.displayName}'." } };

                case "ban":
                    LevelSessionServer.Instance.ServerSetBanForId(target.displayName, banned: true);
                    target.connectionToClient?.Disconnect();
                    return new RouteResponse { StatusCode = 200, Body = new { ok = true, message = $"Banned '{target.displayName}'." } };

                case "banip":
                {
                    string ip = target.connectionToClient != null
                        ? LevelSessionServer.NormalizeIp(target.connectionToClient.address)
                        : string.Empty;
                    if (string.IsNullOrEmpty(ip))
                        return new RouteResponse { StatusCode = 400, Body = new { ok = false, error = "Could not resolve player IP." } };

                    LevelSessionServer.Instance.ServerSetBanForIp(ip, banned: true);
                    target.connectionToClient?.Disconnect();
                    return new RouteResponse { StatusCode = 200, Body = new { ok = true, message = $"Banned IP {ip} ({target.displayName})." } };
                }

                case "toggle_kaplao":
                {
                    KaplaoNetworkManager manager = KaplaoNetworkManager.Instance;
                    if (manager == null)
                        return new RouteResponse { StatusCode = 500, Body = new { ok = false, error = "NetworkManager unavailable." } };

                    if (target.role == PlayerRole.Kaplao)
                    {
                        bool demoted = manager.TryDemoteKaplaoToRunner(target.netId, actorNetId: target.netId);
                        return demoted
                            ? new RouteResponse { StatusCode = 200, Body = new { ok = true, message = $"Demoted '{target.displayName}' to Runner." } }
                            : new RouteResponse { StatusCode = 400, Body = new { ok = false, error = "Failed to demote player." } };
                    }

                    bool promoted = manager.TryPromoteRunnerToKaplao(target.netId, actorNetId: target.netId, bypassHubLock: true);
                    return promoted
                        ? new RouteResponse { StatusCode = 200, Body = new { ok = true, message = $"Promoted '{target.displayName}' to Kaplao." } }
                        : new RouteResponse { StatusCode = 400, Body = new { ok = false, error = "Failed to promote player." } };
                }

                case "toggle_mod":
                {
                    bool nextMod = !target.isModerator;
                    LevelSessionServer.Instance.ServerSetModeratorForId(target.displayName, nextMod);
                    return new RouteResponse { StatusCode = 200, Body = new { ok = true, message = $"Moderator for '{target.displayName}': {(nextMod ? "ON" : "OFF")}." } };
                }

                case "give_coins":
                {
                    if (DedicatedServerEconomyService.Instance == null)
                        return new RouteResponse { StatusCode = 500, Body = new { ok = false, error = "Economy service unavailable." } };

                    int coins;
                    if (!amount.HasValue)
                    {
                        coins = 50;
                    }
                    else if (amount.Value <= 0 || amount.Value > 10000)
                    {
                        return new RouteResponse
                        {
                            StatusCode = 400,
                            Body = new { ok = false, error = "Amount must be between 1 and 10000 KC." }
                        };
                    }
                    else
                    {
                        coins = amount.Value;
                    }

                    string desc = string.IsNullOrWhiteSpace(reason) ? "Web Panel reward" : reason.Trim();
                    bool ok = DedicatedServerEconomyService.Instance.TryGrantAdminCoins(
                        target,
                        target.displayName,
                        coins,
                        desc,
                        out string msg);
                    return new RouteResponse
                    {
                        StatusCode = ok ? 200 : 400,
                        Body = new { ok, message = ok ? msg : null, error = ok ? null : msg }
                    };
                }

                default:
                    return new RouteResponse { StatusCode = 400, Body = new { ok = false, error = $"Unknown action '{action}'." } };
            }
        }

        static int CountOnlinePlayers()
        {
            if (!NetworkServer.active)
                return 0;

            int count = 0;
            foreach (var kv in NetworkServer.spawned)
            {
                if (kv.Value != null && kv.Value.GetComponent<NetworkPlayer>() != null)
                    count++;
            }

            return count;
        }

        static string[] ToSortedArray(HashSet<string> set)
        {
            if (set == null || set.Count == 0)
                return Array.Empty<string>();

            var arr = new string[set.Count];
            set.CopyTo(arr);
            Array.Sort(arr, StringComparer.OrdinalIgnoreCase);
            return arr;
        }

        static string GetConfiguredPassword()
        {
            return DedicatedServerRuntime.Instance != null && DedicatedServerRuntime.Instance.ActiveConfig != null
                ? DedicatedServerRuntime.Instance.ActiveConfig.webPanelPassword ?? string.Empty
                : string.Empty;
        }

        static bool HasPasswordConfigured() => !string.IsNullOrEmpty(GetConfiguredPassword());

        static bool IsAuthorized(HttpListenerRequest req)
        {
            string expected = GetConfiguredPassword();
            if (string.IsNullOrEmpty(expected))
                return true;

            string tokenHeader = req.Headers["X-Server-Token"];
            if (!string.IsNullOrEmpty(tokenHeader) && string.Equals(tokenHeader, expected, StringComparison.Ordinal))
                return true;

            string authHeader = req.Headers["Authorization"];
            if (!string.IsNullOrEmpty(authHeader) && authHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            {
                string bearer = authHeader.Substring(7);
                if (string.Equals(bearer, expected, StringComparison.Ordinal))
                    return true;
            }

            Cookie cookie = req.Cookies[AuthCookieName];
            if (cookie != null && !string.IsNullOrEmpty(cookie.Value))
            {
                string decoded = Uri.UnescapeDataString(cookie.Value);
                if (string.Equals(decoded, expected, StringComparison.Ordinal))
                    return true;
            }

            return false;
        }

        static async Task<string> ReadBodyAsync(HttpListenerRequest req)
        {
            if (req == null || !req.HasEntityBody)
                return string.Empty;

            using var reader = new StreamReader(req.InputStream, req.ContentEncoding ?? Encoding.UTF8);
            return await reader.ReadToEndAsync();
        }

        static JObject ParseJsonObject(string raw)
        {
            if (string.IsNullOrWhiteSpace(raw))
                return new JObject();

            try
            {
                return JObject.Parse(raw);
            }
            catch
            {
                return new JObject();
            }
        }

        static void WriteJsonResponse(HttpListenerResponse res, int statusCode, object payload)
        {
            string json = JsonConvert.SerializeObject(payload);
            WriteTextResponse(res, statusCode, "application/json; charset=utf-8", json);
        }

        static void WriteTextResponse(HttpListenerResponse res, int statusCode, string contentType, string body)
        {
            byte[] bytes = Encoding.UTF8.GetBytes(body ?? string.Empty);
            res.StatusCode = statusCode;
            res.ContentType = contentType;
            res.ContentEncoding = Encoding.UTF8;
            res.ContentLength64 = bytes.Length;
            res.Headers["Cache-Control"] = "no-store";
            res.OutputStream.Write(bytes, 0, bytes.Length);
        }
    }
}
