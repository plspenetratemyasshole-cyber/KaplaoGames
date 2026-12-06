using System;
using System.Collections;
using KaplaoGames.Client;
using KaplaoGames.Network;
using KaplaoGames.Server;
using KaplaoGames.Shared;
using kcp2k;
using Mirror;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace KaplaoGames.DedicatedServer
{
    [DisallowMultipleComponent]
    public sealed class DedicatedServerRuntime : MonoBehaviour
    {
        public const string ServerBootstrapSceneName = "ServerBootstrap";
        public const string ServerBootstrapScenePath = "Assets/Scenes/ServerBootstrap.unity";
        public const string GameScenePath = "Assets/Scenes/SampleScene.unity";

        public static DedicatedServerRuntime Instance { get; private set; }
        public static bool IsDedicatedServerActive => Instance != null && Instance.isInitializedAsDedicatedServer;
        public static bool IsDuelServerMode { get; private set; }
        public static DuelLaunchOptions DuelLaunchArgs { get; private set; }

        public sealed class DuelLaunchOptions
        {
            public string matchId = string.Empty;
            public string playerAEmail = string.Empty;
            public string playerANickname = "Player A";
            public string playerBEmail = string.Empty;
            public string playerBNickname = "Player B";
            public string matchSecret = string.Empty;
            public string websiteUrl = string.Empty;
            public string gameServerSecret = string.Empty;
            public ushort port;
        }

        bool isInitializedAsDedicatedServer;
        bool isShuttingDown;
        bool isSwitchingWorld;
        DateTime? serverStartedUtc;

        public DedicatedServerConfig ActiveConfig { get; private set; } = new DedicatedServerConfig();
        public bool IsServerRunning => NetworkServer.active;
        public bool IsSwitchingWorld => isSwitchingWorld;
        public string ActiveWorldName => WorldSession.HasActiveWorld ? WorldSession.ActiveWorldName : string.Empty;
        public double UptimeSeconds => serverStartedUtc.HasValue
            ? Math.Max(0d, (DateTime.UtcNow - serverStartedUtc.Value).TotalSeconds)
            : 0d;

        void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(gameObject);
                return;
            }

            if (!ShouldActivateAsDedicatedServer())
            {
                enabled = false;
                return;
            }

            Instance = this;
            DontDestroyOnLoad(gameObject);
            isInitializedAsDedicatedServer = true;

            ActiveConfig = DedicatedServerConfig.LoadOrCreate();
            ParseDuelCommandLineArgs();

            ApplyHeadlessSettings();

            bool mirrorConsole = !Application.isEditor && (Application.isBatchMode || Application.isConsolePlatform || IsHeadlessEnvironment());
            DedicatedServerLogBuffer.Initialize(enableConsoleMirror: mirrorConsole, enableFileLogging: true);

            EnsureComponent<DedicatedServerMainThreadDispatcher>();
            if (!IsDuelServerMode)
                EnsureComponent<DedicatedServerAutoSave>();
            EnsureComponent<DedicatedServerEconomyService>();
            EnsureComponent<DedicatedServerTradeManager>();
            if (!IsDuelServerMode)
                EnsureComponent<DedicatedServerWebPanel>();
            if (IsDuelServerMode)
                EnsureComponent<DedicatedServerDuelManager>();

            DedicatedServerLogBuffer.LogInfo(
                $"DedicatedServerRuntime initialized (port={ActiveConfig.port}, transport={ActiveConfig.transport}, tickRate={ActiveConfig.targetTickRate}, hubOnly={ActiveConfig.hubOnlyMode}).");
        }

        void Start()
        {
            if (!isInitializedAsDedicatedServer)
                return;

            DedicatedServerWebPanel webPanel = GetComponent<DedicatedServerWebPanel>();
            if (webPanel != null && ActiveConfig.webPanelEnabled)
                webPanel.StartServer(ActiveConfig);

#if !UNITY_EDITOR
            DedicatedServerCommands.StartConsoleInputReader();
#endif

            EnsureNetworkManagerConfigured();

            if (IsDuelServerMode)
            {
                if (!StartDuelServer(out string duelError))
                {
                    DedicatedServerLogBuffer.LogError($"Failed to start Duel server: {duelError}");
                    Application.Quit(1);
                }
                return;
            }

            if (ActiveConfig.autoStartServer && !string.IsNullOrWhiteSpace(ActiveConfig.worldName))
            {
                if (!StartWorldServer(ActiveConfig.worldName, out string error))
                    DedicatedServerLogBuffer.LogWarn($"Auto-start failed for world '{ActiveConfig.worldName}': {error}");
            }
            else
            {
                string url = webPanel != null && !string.IsNullOrWhiteSpace(webPanel.BoundUrl)
                    ? webPanel.BoundUrl
                    : $"http://{ActiveConfig.webPanelBindHost}:{ActiveConfig.webPanelPort}/";
                DedicatedServerLogBuffer.LogInfo($"Waiting for world selection via Web Panel: {url}");
            }
        }

        void OnDestroy()
        {
            if (Instance == this)
            {
                DedicatedServerCommands.StopConsoleInputReader();
                DedicatedServerLogBuffer.Shutdown();
                Instance = null;
            }
        }

        public static bool ShouldActivateAsDedicatedServer()
        {
#if UNITY_SERVER || KAPLAO_SERVER
            return true;
#else
            if (DedicatedServerConfig.HasCommandLineFlag("-dedicated-server"))
                return true;

            Scene active = SceneManager.GetActiveScene();
            return string.Equals(active.name, ServerBootstrapSceneName, StringComparison.OrdinalIgnoreCase);
#endif
        }

        static bool IsHeadlessEnvironment()
        {
#if UNITY_SERVER || KAPLAO_SERVER
            return true;
#else
            return Application.isBatchMode || SystemInfo.graphicsDeviceType == UnityEngine.Rendering.GraphicsDeviceType.Null;
#endif
        }

        void ApplyHeadlessSettings()
        {
            QualitySettings.vSyncCount = 0;
            Application.targetFrameRate = ActiveConfig != null ? ActiveConfig.targetTickRate : 30;
            AudioListener.volume = 0f;
            Application.runInBackground = true;
        }

        T EnsureComponent<T>() where T : Component
        {
            T comp = GetComponent<T>();
            if (comp == null)
                comp = gameObject.AddComponent<T>();
            return comp;
        }

        public KaplaoNetworkManager ResolveNetworkManager()
        {
            if (KaplaoNetworkManager.Instance != null)
                return KaplaoNetworkManager.Instance;

            return FindFirstObjectByType<KaplaoNetworkManager>();
        }

        void EnsureNetworkManagerConfigured()
        {
            KaplaoNetworkManager manager = ResolveNetworkManager();
            if (manager == null)
            {
                GameObject nmGo = new GameObject("NetworkManager");
                manager = nmGo.AddComponent<KaplaoNetworkManager>();
                KcpTransport kcp = nmGo.AddComponent<KcpTransport>();
                nmGo.AddComponent<TelepathyTransport>();
                nmGo.AddComponent<NetworkTransportConfig>();
                manager.transport = kcp;
                DedicatedServerLogBuffer.LogWarn("KaplaoNetworkManager was not found in scene; created fallback NetworkManager without prefabs.");
            }

            manager.dontDestroyOnLoad = true;
            manager.autoCreatePlayer = false;
            manager.offlineScene = ServerBootstrapScenePath;
            manager.onlineScene = GameScenePath;
            manager.sendRate = ActiveConfig.targetTickRate;
        }

        public bool StartWorldServer(string worldName, out string error)
        {
            error = null;
            if (!WorldSaveService.TryValidateWorldName(worldName, out string sanitized, out error))
                return false;

            if (!WorldSaveService.WorldExists(sanitized))
            {
                error = $"World '{sanitized}' does not exist.";
                return false;
            }

            if (NetworkServer.active || NetworkClient.active)
            {
                error = "Server is already running.";
                return false;
            }

            KaplaoNetworkManager manager = ResolveNetworkManager();
            if (manager == null)
            {
                error = "KaplaoNetworkManager not found.";
                return false;
            }

            EnsureNetworkManagerConfigured();

            ActiveConfig.worldName = sanitized;
            ApplyHeadlessSettings();
            manager.sendRate = ActiveConfig.targetTickRate;

            WorldSession.SelectExistingWorld(sanitized);

            manager.StartDedicatedServer(
                ActiveConfig.port,
                ActiveConfig.UseTcpTransport,
                ActiveConfig.maxPlayers);

            serverStartedUtc = DateTime.UtcNow;
            DedicatedServerAutoSave.Instance?.ResetAutoSaveTimer();
            DedicatedServerLogBuffer.LogNet(
                $"Starting dedicated server for world '{sanitized}' on port {ActiveConfig.port} ({ActiveConfig.transport.ToUpperInvariant()}).");
            return true;
        }

        public void StopWorldServer(bool saveFirst = true)
        {
            if (saveFirst && NetworkServer.active && WorldSession.HasActiveWorld && !WorldSession.IsBrowsePlaySession)
            {
                if (!DedicatedServerAutoSave.Instance.SaveNow(createBackup: false, out string saveError, preserveRunningScript: false))
                    DedicatedServerLogBuffer.LogWarn($"Save before stop failed: {saveError}");
            }

            KaplaoNetworkManager manager = ResolveNetworkManager();
            if (manager != null && NetworkServer.active)
            {
                manager.StopServer();
            }
            else if (NetworkServer.active)
            {
                NetworkServer.Shutdown();
            }

            WorldSession.Clear();
            serverStartedUtc = null;
            DedicatedServerLogBuffer.LogNet("Dedicated server stopped.");
        }

        public bool SwitchWorld(string worldName, out string error)
        {
            error = null;
            if (!WorldSaveService.TryValidateWorldName(worldName, out string sanitized, out error))
                return false;

            if (!WorldSaveService.WorldExists(sanitized))
            {
                error = $"World '{sanitized}' does not exist.";
                return false;
            }

            if (isSwitchingWorld)
            {
                error = "A world switch is already in progress.";
                return false;
            }

            if (!NetworkServer.active)
                return StartWorldServer(sanitized, out error);

            StartCoroutine(SwitchWorldRoutine(sanitized));
            return true;
        }

        IEnumerator SwitchWorldRoutine(string targetWorldName)
        {
            isSwitchingWorld = true;
            try
            {
                DedicatedServerLogBuffer.LogInfo($"Switching world to '{targetWorldName}'...");
                StopWorldServer(saveFirst: true);

                float timeout = 10f;
                while (timeout > 0f &&
                       (NetworkServer.active ||
                        KaplaoNetworkManager.loadingSceneAsync != null ||
                        !string.Equals(SceneManager.GetActiveScene().name, ServerBootstrapSceneName, StringComparison.OrdinalIgnoreCase)))
                {
                    timeout -= Time.unscaledDeltaTime;
                    yield return null;
                }

                yield return null;

                if (!StartWorldServer(targetWorldName, out string startError))
                    DedicatedServerLogBuffer.LogError($"Failed to start switched world '{targetWorldName}': {startError}");
            }
            finally
            {
                isSwitchingWorld = false;
            }
        }

        public bool ReloadActiveWorld(out string error)
        {
            error = null;
            if (!NetworkServer.active || !WorldSession.HasActiveWorld)
            {
                error = "No active world is currently running.";
                return false;
            }

            string worldName = WorldSession.ActiveWorldName;
            if (!WorldSaveService.TryLoadWorld(worldName, out LevelData data, out error))
                return false;

            LevelGridServer grid = LevelGridServer.Instance;
            if (grid == null)
                return SwitchWorld(worldName, out error);

            LevelSessionServer.Instance?.ServerStopScript();

            WorldCustomTextureService.ClearRuntime();
            WorldCustomTextureService.LoadActiveWorldIntoRegistry();
            WorldScriptProjectService.ClearRuntime();
            WorldScriptProjectService.TryEnsureProjectForWorld(worldName, data.script, out _);

            data.script = WorldScriptProjectService.GetEntryScriptContent();
            grid.ImportLevelData(data);

            LevelSessionServer session = LevelSessionServer.Instance;
            if (session != null)
            {
                session.ServerNotifyLevelScriptLoaded();
                session.ServerBroadcastScriptProject();
            }

            KaplaoCursorServer.ServerResetAllKaplaoPlaceColors();

            foreach (NetworkConnectionToClient conn in NetworkServer.connections.Values)
            {
                if (conn == null || !conn.isReady)
                    continue;

                session?.ServerSyncAllCustomTexturesToConnection(conn);
                session?.ServerSyncScriptProjectToConnection(conn);
                session?.ServerSyncBannedIdsToConnection(conn);
                grid.ServerResyncTileObserversForConnection(conn);
            }

            foreach (var kv in NetworkServer.spawned)
            {
                if (kv.Value != null && kv.Value.TryGetComponent(out RunnerMovementServer runner))
                    runner.ServerSetPosition(RunnerSpawnPoint.GetPosition());
            }

            if (ActiveConfig != null && ActiveConfig.autoStartWorldScript && session != null)
                session.ServerTryStartScript(session.LevelScript, out _);

            DedicatedServerLogBuffer.LogInfo($"Reloaded active world '{worldName}'.");
            return true;
        }

        public bool ApplyRuntimeConfig(DedicatedServerConfig updatedConfig, bool saveToDisk, out string error)
        {
            error = null;
            if (updatedConfig == null)
            {
                error = "Config is null.";
                return false;
            }

            updatedConfig.Sanitize();
            ActiveConfig = updatedConfig.Clone();

            ApplyHeadlessSettings();

            KaplaoNetworkManager manager = ResolveNetworkManager();
            if (manager != null)
            {
                manager.sendRate = ActiveConfig.targetTickRate;
                manager.maxConnections = Mathf.Clamp(ActiveConfig.maxPlayers, 1, 100);
            }

            if (NetworkServer.active && LevelSessionServer.Instance != null)
                LevelSessionServer.Instance.isBrowsePlaySession = WorldSession.IsBrowsePlaySession || ActiveConfig.hubOnlyMode;

            DedicatedServerAutoSave.Instance?.ResetAutoSaveTimer();

            if (saveToDisk)
                return ActiveConfig.SaveToFile(out error);

            return true;
        }

        public void ShutdownGracefully()
        {
            if (isShuttingDown)
                return;

            isShuttingDown = true;
            DedicatedServerLogBuffer.LogInfo("Shutting down Kaplao Dedicated Server...");

            try
            {
                DedicatedServerAutoSave.Instance?.MarkQuitSaved();
                StopWorldServer(saveFirst: true);
            }
            catch (Exception ex)
            {
                DedicatedServerLogBuffer.LogError($"Error during server stop: {ex.Message}", ex.StackTrace);
            }

            GetComponent<DedicatedServerWebPanel>()?.StopServer();
            DedicatedServerCommands.StopConsoleInputReader();

#if UNITY_EDITOR
            UnityEditor.EditorApplication.isPlaying = false;
#else
            Application.Quit();
#endif
        }

        void ParseDuelCommandLineArgs()
        {
            string[] args = Environment.GetCommandLineArgs();
            bool hasDuelFlag = false;
            var opts = new DuelLaunchOptions();

            for (int i = 0; i < args.Length; i++)
            {
                string arg = args[i];
                if (string.Equals(arg, "-duel", StringComparison.OrdinalIgnoreCase))
                {
                    hasDuelFlag = true;
                }
                else if (i + 1 < args.Length)
                {
                    string val = args[i + 1];
                    if (string.Equals(arg, "-matchId", StringComparison.OrdinalIgnoreCase))
                    {
                        opts.matchId = val ?? string.Empty;
                        i++;
                    }
                    else if (string.Equals(arg, "-playerAEmail", StringComparison.OrdinalIgnoreCase))
                    {
                        opts.playerAEmail = val ?? string.Empty;
                        i++;
                    }
                    else if (string.Equals(arg, "-playerANickname", StringComparison.OrdinalIgnoreCase))
                    {
                        opts.playerANickname = string.IsNullOrWhiteSpace(val) ? "Player A" : val;
                        i++;
                    }
                    else if (string.Equals(arg, "-playerBEmail", StringComparison.OrdinalIgnoreCase))
                    {
                        opts.playerBEmail = val ?? string.Empty;
                        i++;
                    }
                    else if (string.Equals(arg, "-playerBNickname", StringComparison.OrdinalIgnoreCase))
                    {
                        opts.playerBNickname = string.IsNullOrWhiteSpace(val) ? "Player B" : val;
                        i++;
                    }
                    else if (string.Equals(arg, "-matchSecret", StringComparison.OrdinalIgnoreCase))
                    {
                        opts.matchSecret = val ?? string.Empty;
                        i++;
                    }
                    else if (string.Equals(arg, "-websiteUrl", StringComparison.OrdinalIgnoreCase))
                    {
                        opts.websiteUrl = PublicLevelCatalogConfig.NormalizeWebsiteUrl(val);
                        i++;
                    }
                    else if (string.Equals(arg, "-gameServerSecret", StringComparison.OrdinalIgnoreCase))
                    {
                        opts.gameServerSecret = val ?? string.Empty;
                        i++;
                    }
                    else if (string.Equals(arg, "-port", StringComparison.OrdinalIgnoreCase))
                    {
                        if (ushort.TryParse(val, out ushort parsedPort) && parsedPort > 0)
                            opts.port = parsedPort;
                        i++;
                    }
                }
            }

            IsDuelServerMode = hasDuelFlag;
            DuelLaunchArgs = hasDuelFlag ? opts : null;

            if (!hasDuelFlag || ActiveConfig == null)
                return;

            if (opts.port > 0)
                ActiveConfig.port = opts.port;
            if (!string.IsNullOrWhiteSpace(opts.websiteUrl))
                ActiveConfig.websiteUrl = opts.websiteUrl;
            if (!string.IsNullOrWhiteSpace(opts.gameServerSecret))
                ActiveConfig.gameServerSecret = opts.gameServerSecret;

            ActiveConfig.webPanelEnabled = false;
            ActiveConfig.autoSaveIntervalSeconds = 0;
        }

        public bool StartDuelServer(out string error)
        {
            error = null;
            if (NetworkServer.active || NetworkClient.active)
            {
                error = "Server is already running.";
                return false;
            }

            KaplaoNetworkManager manager = ResolveNetworkManager();
            if (manager == null)
            {
                error = "KaplaoNetworkManager not found.";
                return false;
            }

            NetworkTransportConfig transportConfig = manager.GetComponent<NetworkTransportConfig>();
            if (transportConfig != null)
            {
                transportConfig.ConfigureTransport(
                    ActiveConfig.transport,
                    ActiveConfig.port,
                    ActiveConfig.bindAddress);
            }

            manager.maxConnections = 4;
            WorldSession.ClearActiveWorld();
            manager.StartServer();
            serverStartedUtc = DateTime.UtcNow;

            DedicatedServerLogBuffer.LogInfo(
                $"Duel server started on port {ActiveConfig.port} for match '{DuelLaunchArgs?.matchId}'.");
            return true;
        }
    }
}
