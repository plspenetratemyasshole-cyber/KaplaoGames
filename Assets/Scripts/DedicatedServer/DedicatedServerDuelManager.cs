using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using KaplaoGames.Network;
using KaplaoGames.Server;
using KaplaoGames.Shared;
using Mirror;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Networking;

namespace KaplaoGames.DedicatedServer
{
    [DisallowMultipleComponent]
    public sealed class DedicatedServerDuelManager : MonoBehaviour
    {
        public static DedicatedServerDuelManager Instance { get; private set; }

        public enum DuelPhase
        {
            WaitingForPlayers,
            MapSelect,
            LoadingMap,
            Countdown,
            Racing,
            RoundEnd,
            MatchEnd
        }

        const float WaitingForPlayersTimeout = 30f;
        const float MapSelectDuration = 15f;
        const float LoadingMapTimeout = 20f;
        const float CountdownDuration = 3.0f;
        const float RacingSafetyTimeout = 600f;
        const float RoundEndDuration = 3.5f;
        const float MatchEndQuitDelay = 8f;
        const float ForfeitQuitDelay = 6f;
        const int RoundsToWin = 3;
        const int CatalogChunkBytes = 12000;

        DuelPhase currentPhase = DuelPhase.WaitingForPlayers;
        float phaseTimer;
        float lastBroadcastTime;
        bool bootReady;
        bool matchResultSubmitted;
        bool isQuitting;

        readonly List<KaplaoDuelMapEntry> mapCatalog = new List<KaplaoDuelMapEntry>();
        string cachedCatalogJson = "[]";
        readonly List<string> playedMapIds = new List<string>();
        readonly List<KaplaoDuelRoundRecord> roundsLog = new List<KaplaoDuelRoundRecord>();

        NetworkConnectionToClient connA;
        NetworkConnectionToClient connB;
        NetworkPlayer playerA;
        NetworkPlayer playerB;

        int scoreA;
        int scoreB;
        int roundNumber = 1;
        bool pickerIsA;
        bool loadedA;
        bool loadedB;
        string currentMapId = string.Empty;
        string currentMapTitle = string.Empty;
        string currentMapRank = string.Empty;
        string currentPickerEmail = string.Empty;
        float raceStartTime;
        string lastRoundWinnerNickname = string.Empty;
        float lastRoundDurationSec;
        string matchWinnerNickname = string.Empty;
        string matchWinnerEmail = string.Empty;
        string finishReason = string.Empty;
        bool serverMapReady;

        string MapCacheDir => Path.Combine(Application.persistentDataPath, "DuelMapCache");

        void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(this);
                return;
            }
            Instance = this;
        }

        void OnDestroy()
        {
            if (Instance == this)
                Instance = null;
        }

        void Start()
        {
            if (!DedicatedServerRuntime.IsDuelServerMode)
            {
                enabled = false;
                return;
            }

            StartCoroutine(BootAndFetchMapsRoutine());
        }

        IEnumerator BootAndFetchMapsRoutine()
        {
            while (!NetworkServer.active)
                yield return null;

            string baseUrl = GetWebsiteUrl();
            string secret = GetGameServerSecret();
            string url = $"{baseUrl}/api/game/duels/maps";

            using (UnityWebRequest req = UnityWebRequest.Get(url))
            {
                req.timeout = 15;
                if (!string.IsNullOrEmpty(secret))
                    req.SetRequestHeader("X-Kaplao-Game-Secret", secret);

                yield return req.SendWebRequest();

                if (req.result != UnityWebRequest.Result.Success)
                {
                    DedicatedServerLogBuffer.LogError($"[DuelManager] Failed to fetch duel maps: {req.error} ({req.responseCode})");
                    yield return StartCoroutine(PostMatchCancelRoutine("failed_to_fetch_maps"));
                    QuitServer(1);
                    yield break;
                }

                string body = req.downloadHandler != null ? req.downloadHandler.text : string.Empty;
                if (!TryParseMapCatalog(body))
                {
                    DedicatedServerLogBuffer.LogError("[DuelManager] Duel map catalog was empty or invalid.");
                    yield return StartCoroutine(PostMatchCancelRoutine("invalid_map_catalog"));
                    QuitServer(1);
                    yield break;
                }
            }

            bootReady = true;
            currentPhase = DuelPhase.WaitingForPlayers;
            phaseTimer = WaitingForPlayersTimeout;

            Console.WriteLine("[DUEL_READY]");
            Debug.Log("[DUEL_READY]");
        }

        bool TryParseMapCatalog(string json)
        {
            if (string.IsNullOrWhiteSpace(json))
                return false;

            try
            {
                List<KaplaoDuelMapEntry> parsed = null;
                string trimmed = json.TrimStart();
                if (trimmed.StartsWith("["))
                {
                    parsed = JsonConvert.DeserializeObject<List<KaplaoDuelMapEntry>>(json);
                }
                else
                {
                    JObject obj = JObject.Parse(json);
                    JToken mapsTok = obj["maps"];
                    if (mapsTok != null)
                        parsed = mapsTok.ToObject<List<KaplaoDuelMapEntry>>();
                }

                if (parsed == null || parsed.Count == 0)
                    return false;

                mapCatalog.Clear();
                mapCatalog.AddRange(parsed);
                cachedCatalogJson = JsonConvert.SerializeObject(mapCatalog);
                return true;
            }
            catch (Exception ex)
            {
                DedicatedServerLogBuffer.LogError($"[DuelManager] Map catalog parse error: {ex.Message}");
                return false;
            }
        }

        void Update()
        {
            if (!bootReady || !NetworkServer.active || isQuitting)
                return;

            phaseTimer -= Time.deltaTime;

            switch (currentPhase)
            {
                case DuelPhase.WaitingForPlayers:
                    if (phaseTimer <= 0f)
                    {
                        DedicatedServerLogBuffer.LogWarn("[DuelManager] WaitingForPlayers timed out.");
                        StartCoroutine(CancelAndQuitRoutine("waiting_timeout", 0));
                    }
                    break;

                case DuelPhase.MapSelect:
                    if (phaseTimer <= 0f)
                    {
                        KaplaoDuelMapEntry autoMap = PickRandomUnplayedMap();
                        if (autoMap != null)
                            BeginLoadingMap(autoMap);
                    }
                    else if (Time.unscaledTime - lastBroadcastTime >= 0.5f)
                    {
                        BroadcastState();
                    }
                    break;

                case DuelPhase.LoadingMap:
                    if (phaseTimer <= 0f)
                    {
                        DedicatedServerLogBuffer.LogWarn("[DuelManager] LoadingMap timed out; starting Countdown anyway.");
                        BeginCountdown();
                    }
                    break;

                case DuelPhase.Countdown:
                    if (phaseTimer <= 0f)
                    {
                        BeginRacing();
                    }
                    else if (Time.unscaledTime - lastBroadcastTime >= 0.25f)
                    {
                        BroadcastState();
                    }
                    break;

                case DuelPhase.Racing:
                    if (phaseTimer <= 0f)
                    {
                        if (scoreA != scoreB)
                        {
                            NetworkPlayer leader = scoreA > scoreB ? playerA : playerB;
                            DedicatedServerLogBuffer.LogWarn("[DuelManager] Racing safety timeout reached; awarding match to score leader.");
                            AwardMatchEnd(leader, "timeout");
                        }
                        else
                        {
                            DedicatedServerLogBuffer.LogWarn("[DuelManager] Racing safety timeout reached with tied score; cancelling match.");
                            StartCoroutine(CancelAndQuitRoutine("timeout", 0));
                        }
                    }
                    else if (Time.unscaledTime - lastBroadcastTime >= 0.5f)
                    {
                        BroadcastState();
                    }
                    break;

                case DuelPhase.RoundEnd:
                    if (phaseTimer <= 0f)
                    {
                        if (scoreA >= RoundsToWin)
                        {
                            AwardMatchEnd(playerA, "normal");
                        }
                        else if (scoreB >= RoundsToWin)
                        {
                            AwardMatchEnd(playerB, "normal");
                        }
                        else
                        {
                            roundNumber++;
                            BeginMapSelect();
                        }
                    }
                    break;
            }
        }

        public void ServerOnPlayerVerified(NetworkConnectionToClient conn, NetworkPlayer player)
        {
            if (!DedicatedServerRuntime.IsDuelServerMode || conn == null || player == null)
                return;

            var args = DedicatedServerRuntime.DuelLaunchArgs;
            if (args == null)
                return;

            string email = (player.accountEmail ?? string.Empty).Trim();
            bool isA = !string.IsNullOrEmpty(args.playerAEmail) &&
                       string.Equals(email, args.playerAEmail.Trim(), StringComparison.OrdinalIgnoreCase);
            bool isB = !string.IsNullOrEmpty(args.playerBEmail) &&
                       string.Equals(email, args.playerBEmail.Trim(), StringComparison.OrdinalIgnoreCase);

            if (!isA && !isB)
            {
                DedicatedServerLogBuffer.LogWarn($"[DuelManager] Disconnecting unauthorized player '{email}' (expected '{args.playerAEmail}' or '{args.playerBEmail}').");
                conn.Disconnect();
                return;
            }

            if (isA)
            {
                connA = conn;
                playerA = player;
            }
            else
            {
                connB = conn;
                playerB = player;
            }

            player.isDuelFrozen = currentPhase != DuelPhase.Racing;
            SendCatalogToPlayer(conn, player);
            BroadcastState();

            if (currentPhase == DuelPhase.WaitingForPlayers && playerA != null && playerB != null)
            {
                pickerIsA = UnityEngine.Random.value < 0.5f;
                roundNumber = 1;
                BeginMapSelect();
            }
        }

        public void ServerOnPlayerDisconnected(NetworkConnectionToClient conn)
        {
            if (!DedicatedServerRuntime.IsDuelServerMode || conn == null)
                return;

            bool wasA = connA == conn;
            bool wasB = connB == conn;
            if (!wasA && !wasB)
                return;

            if (wasA)
            {
                connA = null;
                playerA = null;
            }
            if (wasB)
            {
                connB = null;
                playerB = null;
            }

            if (currentPhase == DuelPhase.MapSelect ||
                currentPhase == DuelPhase.LoadingMap ||
                currentPhase == DuelPhase.Countdown ||
                currentPhase == DuelPhase.Racing ||
                currentPhase == DuelPhase.RoundEnd)
            {
                NetworkPlayer remaining = wasA ? playerB : playerA;
                DedicatedServerLogBuffer.LogInfo($"[DuelManager] Player {(wasA ? "A" : "B")} disconnected; awarding forfeit win.");
                AwardMatchEnd(remaining, "forfeit", ForfeitQuitDelay);
            }
        }

        public void ServerHandlePickMap(NetworkPlayer sender, string mapId)
        {
            if (currentPhase != DuelPhase.MapSelect || sender == null)
                return;

            NetworkPlayer expectedPicker = pickerIsA ? playerA : playerB;
            if (sender != expectedPicker)
            {
                sender.TargetDuelFeedback(sender.connectionToClient, true, "It is not your turn to pick a map.");
                return;
            }

            KaplaoDuelMapEntry entry = mapCatalog.Find(m => string.Equals(m.id, mapId, StringComparison.OrdinalIgnoreCase));
            if (entry == null)
            {
                sender.TargetDuelFeedback(sender.connectionToClient, true, "Selected map was not found.");
                return;
            }

            if (playedMapIds.Count < mapCatalog.Count && playedMapIds.Contains(entry.id))
            {
                sender.TargetDuelFeedback(sender.connectionToClient, true, "That map was already played.");
                return;
            }

            BeginLoadingMap(entry);
        }

        public void ServerHandleClientMapLoaded(NetworkPlayer sender, int clientRoundNumber)
        {
            if (currentPhase != DuelPhase.LoadingMap || !serverMapReady || sender == null)
                return;

            if (clientRoundNumber != roundNumber)
                return;

            if (sender == playerA)
                loadedA = true;
            else if (sender == playerB)
                loadedB = true;

            BroadcastState();

            if (loadedA && loadedB)
                BeginCountdown();
        }

        public void ServerNotifyRunnerReachedFinish(NetworkPlayer winner)
        {
            if (currentPhase != DuelPhase.Racing || winner == null)
                return;

            if (winner != playerA && winner != playerB)
                return;

            SetPlayersFrozen(true);

            bool winnerIsA = winner == playerA;
            if (winnerIsA)
                scoreA++;
            else
                scoreB++;

            float duration = Mathf.Max(0f, Time.unscaledTime - raceStartTime);
            lastRoundDurationSec = duration;
            lastRoundWinnerNickname = GetNickname(winnerIsA);

            roundsLog.Add(new KaplaoDuelRoundRecord
            {
                round = roundNumber,
                mapId = currentMapId,
                mapTitle = currentMapTitle,
                mapRank = currentMapRank,
                pickerEmail = currentPickerEmail,
                winnerEmail = winner.accountEmail ?? string.Empty,
                winnerNickname = lastRoundWinnerNickname,
                durationSec = duration
            });

            // Loser picks the next round's map
            pickerIsA = !winnerIsA;

            LevelSessionServer.Instance?.ServerStopScript();

            currentPhase = DuelPhase.RoundEnd;
            phaseTimer = RoundEndDuration;
            BroadcastState();
        }

        void BeginMapSelect()
        {
            currentPhase = DuelPhase.MapSelect;
            phaseTimer = MapSelectDuration;
            SetPlayersFrozen(true);
            BroadcastState();
        }

        void BeginLoadingMap(KaplaoDuelMapEntry map)
        {
            LevelSessionServer.Instance?.ServerStopScript();
            currentPhase = DuelPhase.LoadingMap;
            phaseTimer = LoadingMapTimeout;
            currentMapId = map.id;
            currentMapTitle = map.title;
            currentMapRank = map.rank;
            currentPickerEmail = (pickerIsA ? playerA?.accountEmail : playerB?.accountEmail) ?? string.Empty;
            if (!playedMapIds.Contains(map.id))
                playedMapIds.Add(map.id);

            loadedA = false;
            loadedB = false;
            serverMapReady = false;
            SetPlayersFrozen(true);
            BroadcastState();

            StartCoroutine(DownloadAndLoadMapRoutine(map));
        }

        static string ComputeDeterministicCacheKey(string mapId, string updatedAt)
        {
            string raw = string.IsNullOrEmpty(updatedAt) ? (mapId ?? "map") : $"{mapId}_{updatedAt}";
            using (SHA256 sha = SHA256.Create())
            {
                byte[] hash = sha.ComputeHash(Encoding.UTF8.GetBytes(raw));
                var sb = new StringBuilder(16);
                for (int i = 0; i < 8; i++)
                    sb.Append(hash[i].ToString("X2"));
                return sb.ToString();
            }
        }

        IEnumerator DownloadAndLoadMapRoutine(KaplaoDuelMapEntry map)
        {
            string cacheKey = ComputeDeterministicCacheKey(map.id, map.updatedAt);
            string cacheDir = Path.Combine(Application.persistentDataPath, "DuelMapCache");
            string zipCachePath = Path.Combine(cacheDir, $"{cacheKey}.zip");
            string mapJson = TryReadCachedMap(cacheKey);
            byte[] zipBytes = File.Exists(zipCachePath) ? File.ReadAllBytes(zipCachePath) : null;

            if (zipBytes == null && string.IsNullOrEmpty(mapJson))
            {
                string url = $"{GetWebsiteUrl()}/api/game/duels/maps/{UnityWebRequest.EscapeURL(map.id)}";
                string secret = GetGameServerSecret();
                using (UnityWebRequest req = UnityWebRequest.Get(url))
                {
                    req.timeout = 15;
                    if (!string.IsNullOrEmpty(secret))
                        req.SetRequestHeader("X-Kaplao-Game-Secret", secret);

                    yield return req.SendWebRequest();

                    if (req.result == UnityWebRequest.Result.Success && req.downloadHandler != null)
                    {
                        string rawBody = req.downloadHandler.text;
                        string payloadType = "json";
                        string downloadUrl = null;
                        try
                        {
                            var obj = Newtonsoft.Json.Linq.JObject.Parse(rawBody);
                            payloadType = obj["payloadType"]?.ToString() ?? "json";
                            downloadUrl = obj["downloadUrl"]?.ToString();
                        }
                        catch { }

                        if (payloadType == "zip" && !string.IsNullOrEmpty(downloadUrl))
                        {
                            using (UnityWebRequest zipReq = UnityWebRequest.Get(downloadUrl))
                            {
                                zipReq.timeout = 60;
                                yield return zipReq.SendWebRequest();
                                if (zipReq.result == UnityWebRequest.Result.Success && zipReq.downloadHandler != null)
                                {
                                    zipBytes = zipReq.downloadHandler.data;
                                    if (zipBytes != null && zipBytes.Length > 0)
                                    {
                                        Directory.CreateDirectory(cacheDir);
                                        File.WriteAllBytes(zipCachePath, zipBytes);
                                    }
                                }
                                else
                                {
                                    DedicatedServerLogBuffer.LogError($"[DuelManager] Failed to download zip for '{map.id}': {zipReq.error}");
                                }
                            }
                        }
                        else
                        {
                            mapJson = UnwrapLevelJson(rawBody);
                            if (!string.IsNullOrEmpty(mapJson))
                                TryWriteCachedMap(cacheKey, mapJson);
                        }
                    }
                    else
                    {
                        DedicatedServerLogBuffer.LogError($"[DuelManager] Failed to download map '{map.id}': {req.error}");
                    }
                }
            }

            bool loadedOk = false;
            if (zipBytes != null && zipBytes.Length > 0)
            {
                string duelWorldName = $"duel_{cacheKey}";
                string worldDir = WorldSaveService.GetBrowsePlayWorldDirectory(duelWorldName);
                try
                {
                    if (Directory.Exists(worldDir))
                        Directory.Delete(worldDir, true);
                    Directory.CreateDirectory(worldDir);

                    string fullRoot = Path.GetFullPath(worldDir);
                    using (var ms = new MemoryStream(zipBytes))
                    using (var archive = new ZipArchive(ms, ZipArchiveMode.Read))
                    {
                        foreach (var entry in archive.Entries)
                        {
                            if (string.IsNullOrEmpty(entry.Name))
                                continue;
                            string destPath = Path.GetFullPath(Path.Combine(fullRoot, entry.FullName));
                            if (!destPath.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase))
                                continue;
                            Directory.CreateDirectory(Path.GetDirectoryName(destPath));
                            entry.ExtractToFile(destPath, true);
                        }
                    }

                    WorldSession.SelectBrowsePlayWorld(duelWorldName);
                    WorldCustomTextureService.ClearRuntime();
                    WorldCustomSoundService.ClearRuntime();
                    WorldScriptProjectService.ClearRuntime();

                    if (WorldSaveService.TryLoadWorld(duelWorldName, out LevelData data, out string loadErr) &&
                        data != null &&
                        LevelGridServer.Instance != null)
                    {
                        WorldCustomTextureService.LoadActiveWorldIntoRegistry();
                        WorldScriptProjectService.TryEnsureProjectForWorld(duelWorldName, data.script, out _);
                        data.script = WorldScriptProjectService.GetEntryScriptContent();
                        LevelGridServer.Instance.ImportLevelData(data);
                        loadedOk = true;
                    }
                    else
                    {
                        DedicatedServerLogBuffer.LogError($"[DuelManager] TryLoadWorld failed for '{duelWorldName}': {loadErr}");
                    }
                }
                catch (Exception ex)
                {
                    DedicatedServerLogBuffer.LogError($"[DuelManager] Failed to extract/load zip map '{map.id}': {ex.Message}");
                }

                if (loadedOk)
                {
                    yield return null;
                    var session = LevelSessionServer.Instance;
                    if (session != null)
                    {
                        string entryScript = WorldScriptProjectService.GetEntryScriptContent() ?? string.Empty;
                        session.ServerSetLevelScript(entryScript);
                        session.ServerNotifyLevelScriptLoaded();
                        session.ServerBroadcastScriptProject();
                        if (playerA?.connectionToClient != null)
                            session.ServerSyncAllCustomTexturesToConnection(playerA.connectionToClient);
                        if (playerB?.connectionToClient != null)
                            session.ServerSyncAllCustomTexturesToConnection(playerB.connectionToClient);
                    }
                }
            }
            else if (!string.IsNullOrEmpty(mapJson))
            {
                try
                {
                    WorldCustomTextureService.ClearRuntime();
                    WorldCustomSoundService.ClearRuntime();
                    WorldScriptProjectService.ClearRuntime();

                    LevelData data = JsonConvert.DeserializeObject<LevelData>(mapJson);
                    if (data != null && LevelGridServer.Instance != null)
                    {
                        LevelGridServer.Instance.ImportLevelData(data);
                        loadedOk = true;
                    }
                }
                catch (Exception ex)
                {
                    DedicatedServerLogBuffer.LogError($"[DuelManager] Failed to import level data for '{map.id}': {ex.Message}");
                }

                if (loadedOk)
                {
                    yield return null;
                    var session = LevelSessionServer.Instance;
                    if (session != null)
                    {
                        string script = LevelGridServer.Instance != null ? (session.LevelScript ?? string.Empty) : string.Empty;
                        session.ServerSetLevelScript(script);
                        session.ServerNotifyLevelScriptLoaded();
                    }
                }
            }

            if (!loadedOk)
            {
                DedicatedServerLogBuffer.LogError($"[DuelManager] Map '{map.id}' failed to load; cancelling match.");
                StartCoroutine(CancelAndQuitRoutine("map_load_failed", 1));
                yield break;
            }

            if (LevelSessionServer.Instance != null)
                LevelSessionServer.Instance.ServerSetRunnersCanInteract(false);

            TeleportRunnersToSpawn();
            serverMapReady = true;
            BroadcastState();
        }

        static string UnwrapLevelJson(string rawBody)
        {
            if (string.IsNullOrEmpty(rawBody))
                return null;

            try
            {
                var obj = Newtonsoft.Json.Linq.JObject.Parse(rawBody);
                if (obj.TryGetValue("levelJson", out var levelJsonToken) && levelJsonToken != null)
                    return levelJsonToken.ToString();
                if (obj.TryGetValue("tiles", out _))
                    return rawBody;
            }
            catch (Exception ex)
            {
                DedicatedServerLogBuffer.LogError($"[DuelManager] Failed to parse map JSON envelope: {ex.Message}");
            }

            return rawBody;
        }

        void TeleportRunnersToSpawn()
        {
            Vector3 spawnPos = RunnerSpawnPoint.GetPosition();
            if (Mathf.Approximately(spawnPos.x, 0f) && Mathf.Approximately(spawnPos.y, 0f))
            {
                var startPos = FindFirstObjectByType<NetworkStartPosition>();
                if (startPos != null)
                    spawnPos = startPos.transform.position;
            }

            TeleportRunner(playerA, spawnPos);
            TeleportRunner(playerB, spawnPos);
        }

        static void TeleportRunner(NetworkPlayer player, Vector3 spawnPos)
        {
            if (player == null)
                return;

            if (player.TryGetComponent(out RunnerMovementServer movement))
                movement.ServerTeleportToDuelSpawn(spawnPos);
            else
                player.transform.position = spawnPos;
        }

        void BeginCountdown()
        {
            currentPhase = DuelPhase.Countdown;
            phaseTimer = CountdownDuration;
            SetPlayersFrozen(true);
            TeleportRunnersToSpawn();
            BroadcastState();
        }

        void BeginRacing()
        {
            currentPhase = DuelPhase.Racing;
            phaseTimer = RacingSafetyTimeout;
            raceStartTime = Time.unscaledTime;
            SetPlayersFrozen(false);

            LevelSessionServer session = LevelSessionServer.Instance;
            if (session != null)
            {
                string script = session.LevelScript ?? string.Empty;
                if (!string.IsNullOrWhiteSpace(script))
                {
                    if (!session.ServerTryStartScript(script, out string scriptErr))
                        DedicatedServerLogBuffer.LogWarn($"[DuelManager] Level script did not start: {scriptErr}");
                }
            }

            BroadcastState();
        }

        void AwardMatchEnd(NetworkPlayer winner, string reason, float quitDelay = MatchEndQuitDelay)
        {
            if (currentPhase == DuelPhase.MatchEnd)
                return;

            LevelSessionServer.Instance?.ServerStopScript();
            currentPhase = DuelPhase.MatchEnd;
            finishReason = reason;
            SetPlayersFrozen(true);

            if (winner != null)
            {
                bool winnerIsA = winner == playerA;
                matchWinnerNickname = GetNickname(winnerIsA);
                matchWinnerEmail = winner.accountEmail ?? string.Empty;
            }
            else
            {
                matchWinnerNickname = string.Empty;
                matchWinnerEmail = string.Empty;
            }

            BroadcastState();
            StartCoroutine(SubmitMatchCompleteAndQuitRoutine(quitDelay));
        }

        IEnumerator SubmitMatchCompleteAndQuitRoutine(float delay)
        {
            if (!matchResultSubmitted)
            {
                matchResultSubmitted = true;
                var args = DedicatedServerRuntime.DuelLaunchArgs;
                JArray roundsArr = new JArray();
                for (int i = 0; i < roundsLog.Count; i++)
                {
                    KaplaoDuelRoundRecord r = roundsLog[i];
                    roundsArr.Add(new JObject
                    {
                        ["round"] = r.round,
                        ["mapId"] = r.mapId ?? string.Empty,
                        ["mapTitle"] = r.mapTitle ?? string.Empty,
                        ["mapRank"] = r.mapRank ?? string.Empty,
                        ["pickerEmail"] = r.pickerEmail ?? string.Empty,
                        ["winnerEmail"] = r.winnerEmail ?? string.Empty,
                        ["winnerNickname"] = r.winnerNickname ?? string.Empty,
                        ["durationSec"] = r.durationSec
                    });
                }

                JObject payload = new JObject
                {
                    ["matchId"] = args?.matchId ?? string.Empty,
                    ["winnerEmail"] = matchWinnerEmail ?? string.Empty,
                    ["scoreA"] = scoreA,
                    ["scoreB"] = scoreB,
                    ["finishReason"] = finishReason ?? "normal",
                    ["roundsLog"] = roundsArr
                };

                string url = $"{GetWebsiteUrl()}/api/game/duels/match-complete";
                yield return StartCoroutine(PostJsonRoutine(url, payload.ToString(Formatting.None)));
            }

            yield return new WaitForSecondsRealtime(delay);
            QuitServer(0);
        }

        IEnumerator CancelAndQuitRoutine(string reason, int exitCode)
        {
            LevelSessionServer.Instance?.ServerStopScript();
            isQuitting = true;
            yield return StartCoroutine(PostMatchCancelRoutine(reason));
            QuitServer(exitCode);
        }

        IEnumerator PostMatchCancelRoutine(string reason)
        {
            var args = DedicatedServerRuntime.DuelLaunchArgs;
            JObject payload = new JObject
            {
                ["matchId"] = args?.matchId ?? string.Empty,
                ["reason"] = reason ?? "cancelled"
            };
            string url = $"{GetWebsiteUrl()}/api/game/duels/match-cancel";
            yield return StartCoroutine(PostJsonRoutine(url, payload.ToString(Formatting.None)));
        }

        IEnumerator PostJsonRoutine(string url, string jsonBody)
        {
            byte[] bodyBytes = Encoding.UTF8.GetBytes(jsonBody);
            using (UnityWebRequest req = new UnityWebRequest(url, UnityWebRequest.kHttpVerbPOST))
            {
                req.uploadHandler = new UploadHandlerRaw(bodyBytes);
                req.downloadHandler = new DownloadHandlerBuffer();
                req.timeout = 10;
                req.SetRequestHeader("Content-Type", "application/json");
                string secret = GetGameServerSecret();
                if (!string.IsNullOrEmpty(secret))
                    req.SetRequestHeader("X-Kaplao-Game-Secret", secret);

                yield return req.SendWebRequest();
                if (req.result != UnityWebRequest.Result.Success)
                    DedicatedServerLogBuffer.LogWarn($"[DuelManager] POST {url} failed: {req.error} ({req.responseCode})");
            }
        }

        void SendCatalogToPlayer(NetworkConnectionToClient conn, NetworkPlayer player)
        {
            if (conn == null || player == null || string.IsNullOrEmpty(cachedCatalogJson))
                return;

            byte[] bytes = Encoding.UTF8.GetBytes(cachedCatalogJson);
            if (bytes.Length <= CatalogChunkBytes)
            {
                player.TargetDuelCatalog(conn, cachedCatalogJson);
                return;
            }

            player.TargetDuelCatalogBegin(conn);
            int offset = 0;
            while (offset < cachedCatalogJson.Length)
            {
                int len = Math.Min(4000, cachedCatalogJson.Length - offset);
                player.TargetDuelCatalogChunk(conn, cachedCatalogJson.Substring(offset, len));
                offset += len;
            }
            player.TargetDuelCatalogFinish(conn);
        }

        void BroadcastState()
        {
            lastBroadcastTime = Time.unscaledTime;
            if (playerA != null && connA != null)
                playerA.TargetDuelStateUpdated(connA, BuildStateJsonFor(isPlayerA: true));
            if (playerB != null && connB != null)
                playerB.TargetDuelStateUpdated(connB, BuildStateJsonFor(isPlayerA: false));
        }

        string BuildStateJsonFor(bool isPlayerA)
        {
            string nickA = GetNickname(true);
            string nickB = GetNickname(false);
            string pickerNick = pickerIsA ? nickA : nickB;
            bool didIWin = !string.IsNullOrEmpty(matchWinnerEmail) &&
                           string.Equals(matchWinnerEmail, isPlayerA ? playerA?.accountEmail : playerB?.accountEmail, StringComparison.OrdinalIgnoreCase);

            var payload = new KaplaoDuelMatchStatePayload
            {
                matchId = DedicatedServerRuntime.DuelLaunchArgs?.matchId ?? string.Empty,
                phase = currentPhase.ToString(),
                roundNumber = roundNumber,
                roundsToWin = RoundsToWin,
                playerANickname = nickA,
                playerBNickname = nickB,
                scoreA = scoreA,
                scoreB = scoreB,
                amIPlayerA = isPlayerA,
                isMyPickTurn = currentPhase == DuelPhase.MapSelect && (isPlayerA == pickerIsA),
                pickerNickname = pickerNick,
                phaseTimeRemaining = Mathf.Max(0f, phaseTimer),
                playedMapIds = playedMapIds.ToArray(),
                currentMapId = currentMapId,
                currentMapTitle = currentMapTitle,
                currentMapRank = currentMapRank,
                serverMapReady = serverMapReady,
                myMapLoaded = isPlayerA ? loadedA : loadedB,
                opponentMapLoaded = isPlayerA ? loadedB : loadedA,
                countdownSeconds = currentPhase == DuelPhase.Countdown ? Mathf.Max(0f, phaseTimer) : 0f,
                raceElapsedSeconds = currentPhase == DuelPhase.Racing ? Mathf.Max(0f, Time.unscaledTime - raceStartTime) : 0f,
                lastRoundWinnerNickname = lastRoundWinnerNickname,
                lastRoundDurationSec = lastRoundDurationSec,
                matchWinnerNickname = matchWinnerNickname,
                didIWin = didIWin,
                finishReason = finishReason
            };

            return JsonConvert.SerializeObject(payload);
        }

        KaplaoDuelMapEntry PickRandomUnplayedMap()
        {
            if (mapCatalog.Count == 0)
                return null;

            List<KaplaoDuelMapEntry> candidates = new List<KaplaoDuelMapEntry>();
            for (int i = 0; i < mapCatalog.Count; i++)
            {
                if (!playedMapIds.Contains(mapCatalog[i].id))
                    candidates.Add(mapCatalog[i]);
            }

            if (candidates.Count == 0)
                candidates.AddRange(mapCatalog);

            return candidates[UnityEngine.Random.Range(0, candidates.Count)];
        }

        void SetPlayersFrozen(bool frozen)
        {
            if (playerA != null)
                playerA.isDuelFrozen = frozen;
            if (playerB != null)
                playerB.isDuelFrozen = frozen;
        }

        string GetNickname(bool isA)
        {
            var args = DedicatedServerRuntime.DuelLaunchArgs;
            if (isA)
                return playerA != null && !string.IsNullOrWhiteSpace(playerA.displayName)
                    ? playerA.displayName
                    : (args?.playerANickname ?? "Player A");
            return playerB != null && !string.IsNullOrWhiteSpace(playerB.displayName)
                ? playerB.displayName
                : (args?.playerBNickname ?? "Player B");
        }

        string TryReadCachedMap(string mapId)
        {
            try
            {
                string path = Path.Combine(MapCacheDir, $"{mapId}.json");
                return File.Exists(path) ? File.ReadAllText(path, Encoding.UTF8) : null;
            }
            catch
            {
                return null;
            }
        }

        void TryWriteCachedMap(string mapId, string json)
        {
            try
            {
                Directory.CreateDirectory(MapCacheDir);
                string path = Path.Combine(MapCacheDir, $"{mapId}.json");
                File.WriteAllText(path, json, Encoding.UTF8);
            }
            catch { }
        }

        static string GetWebsiteUrl()
        {
            string raw = DedicatedServerRuntime.DuelLaunchArgs?.websiteUrl;
            if (string.IsNullOrWhiteSpace(raw))
                raw = DedicatedServerRuntime.Instance?.ActiveConfig?.websiteUrl;
            return PublicLevelCatalogConfig.NormalizeWebsiteUrl(raw);
        }

        static string GetGameServerSecret()
        {
            string secret = DedicatedServerRuntime.DuelLaunchArgs?.gameServerSecret;
            if (string.IsNullOrWhiteSpace(secret))
                secret = DedicatedServerRuntime.Instance?.ActiveConfig?.gameServerSecret;
            return secret ?? string.Empty;
        }

        static void QuitServer(int exitCode)
        {
#if UNITY_EDITOR
            UnityEditor.EditorApplication.isPlaying = false;
#else
            Application.Quit(exitCode);
#endif
        }
    }
}
