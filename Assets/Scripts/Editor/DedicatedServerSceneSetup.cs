#if UNITY_EDITOR
using KaplaoGames.DedicatedServer;
using KaplaoGames.Network;
using KaplaoGames.Shared;
using kcp2k;
using Mirror;
using UnityEditor;
using UnityEditor.Build.Player;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace KaplaoGames.Editor
{
    public static class DedicatedServerSceneSetup
    {
        public const string ServerBootstrapScenePath = "Assets/Scenes/ServerBootstrap.unity";
        public const string MainMenuScenePath = "Assets/Scenes/MainMenu.unity";
        public const string GameScenePath = "Assets/Scenes/SampleScene.unity";

        const string RunnerPrefabPath = "Assets/Prefabs/Runner.prefab";
        const string KaplaoPrefabPath = "Assets/Prefabs/Kaplao.prefab";
        const string BlockTilePrefabPath = "Assets/Prefabs/BlockTile.prefab";
        const string SpikeTilePrefabPath = "Assets/Prefabs/SpikeTile.prefab";
        const string TriggerTilePrefabPath = "Assets/Prefabs/TriggerTile.prefab";
        const string ParticleTilePrefabPath = "Assets/Prefabs/ParticleTile.prefab";
        const string BulletPrefabPath = "Assets/Prefabs/Bullet.prefab";
        const string KeyframeTilePrefabPath = "Assets/Prefabs/KeyframeTile.prefab";
        const string ExecutorTilePrefabPath = "Assets/Prefabs/ExecutorTile.prefab";

        [MenuItem("Kaplao/Server/Create or Update ServerBootstrap Scene")]
        public static void CreateOrUpdateServerBootstrapMenu()
        {
            CreateOrUpdateServerBootstrapScene(interactive: true);
        }

        public static bool CreateOrUpdateServerBootstrapScene(bool interactive)
        {
            if (interactive && !EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                return false;

            EnsureScenesFolder();

            Scene bootstrapScene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

            GameObject runtimeObject = new GameObject("DedicatedServerRuntime");
            runtimeObject.AddComponent<DedicatedServerRuntime>();
            runtimeObject.AddComponent<DedicatedServerDuelManager>();
            runtimeObject.AddComponent<DedicatedServerMainThreadDispatcher>();
            runtimeObject.AddComponent<DedicatedServerAutoSave>();
            runtimeObject.AddComponent<DedicatedServerWebPanel>();

            GameObject nmObject = new GameObject("NetworkManager");
            KaplaoNetworkManager networkManager = nmObject.AddComponent<KaplaoNetworkManager>();
            KcpTransport kcp = nmObject.AddComponent<KcpTransport>();
            TelepathyTransport telepathy = nmObject.AddComponent<TelepathyTransport>();
            nmObject.AddComponent<NetworkTransportConfig>();

            kcp.Port = PlayerSession.DefaultPort;
            kcp.enabled = true;
            telepathy.Port = PlayerSession.DefaultPort;
            telepathy.enabled = false;

            networkManager.transport = kcp;
            networkManager.dontDestroyOnLoad = true;
            networkManager.autoCreatePlayer = false;
            networkManager.offlineScene = ServerBootstrapScenePath;
            networkManager.onlineScene = GameScenePath;
            networkManager.maxConnections = 15;

            CopyPrefabsFromMainMenuOrAssets(networkManager);

            EditorUtility.SetDirty(runtimeObject);
            EditorUtility.SetDirty(nmObject);
            EditorSceneManager.SaveScene(bootstrapScene, ServerBootstrapScenePath);
            AssetDatabase.SaveAssets();

            Debug.Log($"[DedicatedServerSceneSetup] Saved '{ServerBootstrapScenePath}' with {networkManager.spawnPrefabs.Count} spawnPrefabs.");
            return true;
        }

        static void EnsureScenesFolder()
        {
            if (!AssetDatabase.IsValidFolder("Assets/Scenes"))
                AssetDatabase.CreateFolder("Assets", "Scenes");
        }

        static void CopyPrefabsFromMainMenuOrAssets(KaplaoNetworkManager target)
        {
            Scene mainMenuScene = default;
            bool openedMainMenu = false;

            try
            {
                if (System.IO.File.Exists(MainMenuScenePath))
                {
                    mainMenuScene = EditorSceneManager.OpenScene(MainMenuScenePath, OpenSceneMode.Additive);
                    openedMainMenu = mainMenuScene.IsValid();
                    if (openedMainMenu)
                    {
                        foreach (GameObject root in mainMenuScene.GetRootGameObjects())
                        {
                            KaplaoNetworkManager source = root.GetComponentInChildren<KaplaoNetworkManager>(true);
                            if (source == null)
                                continue;

                            target.kaplaoPrefab = source.kaplaoPrefab;
                            target.runnerPrefab = source.runnerPrefab;
                            target.blockTilePrefab = source.blockTilePrefab;
                            target.spikeTilePrefab = source.spikeTilePrefab;
                            target.triggerTilePrefab = source.triggerTilePrefab;
                            target.particleTilePrefab = source.particleTilePrefab;
                            target.kaplaoBulletPrefab = source.kaplaoBulletPrefab;
                            target.playerPrefab = source.playerPrefab;
                            target.exceptionsDisconnect = source.exceptionsDisconnect;
                            target.sendRate = source.sendRate;

                            if (source.spawnPrefabs != null)
                            {
                                for (int i = 0; i < source.spawnPrefabs.Count; i++)
                                    AddUniquePrefab(target, source.spawnPrefabs[i]);
                            }
                            break;
                        }
                    }
                }
            }
            finally
            {
                if (openedMainMenu && mainMenuScene.IsValid())
                    EditorSceneManager.CloseScene(mainMenuScene, true);
            }

            if (target.kaplaoPrefab == null)
                target.kaplaoPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(KaplaoPrefabPath);
            if (target.runnerPrefab == null)
                target.runnerPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(RunnerPrefabPath);
            if (target.playerPrefab == null)
                target.playerPrefab = target.runnerPrefab;
            if (target.blockTilePrefab == null)
                target.blockTilePrefab = AssetDatabase.LoadAssetAtPath<GameObject>(BlockTilePrefabPath);
            if (target.spikeTilePrefab == null)
                target.spikeTilePrefab = AssetDatabase.LoadAssetAtPath<GameObject>(SpikeTilePrefabPath);
            if (target.triggerTilePrefab == null)
                target.triggerTilePrefab = AssetDatabase.LoadAssetAtPath<GameObject>(TriggerTilePrefabPath);
            if (target.particleTilePrefab == null)
                target.particleTilePrefab = AssetDatabase.LoadAssetAtPath<GameObject>(ParticleTilePrefabPath);
            if (target.kaplaoBulletPrefab == null)
                target.kaplaoBulletPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(BulletPrefabPath);

            AddUniquePrefab(target, target.kaplaoPrefab);
            AddUniquePrefab(target, target.runnerPrefab);
            AddUniquePrefab(target, target.blockTilePrefab);
            AddUniquePrefab(target, target.spikeTilePrefab);
            AddUniquePrefab(target, target.triggerTilePrefab);
            AddUniquePrefab(target, target.particleTilePrefab);
            AddUniquePrefab(target, target.kaplaoBulletPrefab);
            AddUniquePrefab(target, AssetDatabase.LoadAssetAtPath<GameObject>(KeyframeTilePrefabPath));
            AddUniquePrefab(target, AssetDatabase.LoadAssetAtPath<GameObject>(ExecutorTilePrefabPath));
        }

        static void AddUniquePrefab(KaplaoNetworkManager manager, GameObject prefab)
        {
            if (manager == null || prefab == null)
                return;

            if (!manager.spawnPrefabs.Contains(prefab))
                manager.spawnPrefabs.Add(prefab);
        }

        [MenuItem("Kaplao/Server/Verify Setup & Dry-Run")]
        public static void VerifyStage5Batch()
        {
            Debug.Log("[Stage5Verify] Starting Stage 5 verification...");

            // 1. Create/Update ServerBootstrap.unity and verify all references.
            if (!CreateOrUpdateServerBootstrapScene(interactive: false))
                throw new System.InvalidOperationException("CreateOrUpdateServerBootstrapScene failed.");

            Scene bootstrap = EditorSceneManager.OpenScene(ServerBootstrapScenePath, OpenSceneMode.Single);
            GameObject[] roots = bootstrap.GetRootGameObjects();
            if (roots.Length != 2)
                throw new System.InvalidOperationException($"Expected 2 root GameObjects in ServerBootstrap, got {roots.Length}.");

            if (Object.FindFirstObjectByType<Camera>() != null ||
                Object.FindFirstObjectByType<Canvas>() != null ||
                Object.FindFirstObjectByType<AudioListener>() != null ||
                Object.FindFirstObjectByType<Light>() != null)
            {
                throw new System.InvalidOperationException("ServerBootstrap contains forbidden Camera/Canvas/AudioListener/Light.");
            }

            DedicatedServerRuntime runtime = Object.FindFirstObjectByType<DedicatedServerRuntime>();
            if (runtime == null ||
                runtime.GetComponent<DedicatedServerMainThreadDispatcher>() == null ||
                runtime.GetComponent<DedicatedServerAutoSave>() == null ||
                runtime.GetComponent<DedicatedServerWebPanel>() == null)
            {
                throw new System.InvalidOperationException("DedicatedServerRuntime object is missing required components.");
            }

            KaplaoNetworkManager nm = Object.FindFirstObjectByType<KaplaoNetworkManager>();
            if (nm == null ||
                nm.GetComponent<KcpTransport>() == null ||
                nm.GetComponent<TelepathyTransport>() == null ||
                nm.GetComponent<NetworkTransportConfig>() == null)
            {
                throw new System.InvalidOperationException("NetworkManager in ServerBootstrap is missing required network components.");
            }

            if (nm.kaplaoPrefab == null ||
                nm.runnerPrefab == null ||
                nm.playerPrefab == null ||
                nm.blockTilePrefab == null ||
                nm.spikeTilePrefab == null ||
                nm.triggerTilePrefab == null ||
                nm.particleTilePrefab == null ||
                nm.kaplaoBulletPrefab == null)
            {
                throw new System.InvalidOperationException("KaplaoNetworkManager in ServerBootstrap has null prefab reference(s).");
            }

            if (nm.spawnPrefabs == null || nm.spawnPrefabs.Count < 7)
                throw new System.InvalidOperationException($"KaplaoNetworkManager.spawnPrefabs count too low: {nm.spawnPrefabs?.Count ?? 0}");

            for (int i = 0; i < nm.spawnPrefabs.Count; i++)
            {
                if (nm.spawnPrefabs[i] == null)
                    throw new System.InvalidOperationException($"KaplaoNetworkManager.spawnPrefabs[{i}] is null.");
            }

            Debug.Log($"[Stage5Verify] PASS 1: ServerBootstrap.unity verified (2 roots, all 8 prefab fields non-null, {nm.spawnPrefabs.Count} non-null spawnPrefabs).");

            // 2. Dry-run KaplaoServerBuildScope and verify Assets/Resources integrity.
            var beforeSnapshot = CaptureDirectorySnapshot("Assets/Resources");
            using (var scope = new KaplaoServerBuildScope(enterServerBuildFlag: true))
            {
                if (scope.MovedResourceCount < 4)
                    throw new System.InvalidOperationException($"Expected >= 4 moved client resources, got {scope.MovedResourceCount}.");

                if (System.IO.File.Exists("Assets/Resources/KaplaoNicknameFontRegistry.asset") ||
                    System.IO.File.Exists("Assets/Resources/BlockTextureCatalog.asset") ||
                    System.IO.File.Exists("Assets/Resources/RunnerCharacterLibrary.asset") ||
                    System.IO.File.Exists("Assets/Resources/KaplaoToggleButtonStyle.asset") ||
                    System.IO.Directory.Exists("Assets/Resources/UI"))
                {
                    throw new System.InvalidOperationException("Heavy client resources were not moved out during KaplaoServerBuildScope.");
                }

                if (!System.IO.File.Exists("Assets/Resources/PublicLevelCatalogConfig.asset") ||
                    !System.IO.File.Exists("Assets/Resources/KaplaoPrivilegeConfig.asset") ||
                    !System.IO.File.Exists("Assets/Resources/LocalizationTable.asset"))
                {
                    throw new System.InvalidOperationException("Server-required config assets were unexpectedly moved out of Assets/Resources.");
                }

                // 3. Dry-run SampleScene stripping in memory (never save!).
                Scene sampleScene = EditorSceneManager.OpenScene(GameScenePath, OpenSceneMode.Single);
                var processor = new KaplaoServerSceneBuildProcessor();
                processor.OnProcessScene(sampleScene, null);

                if (Object.FindFirstObjectByType<NetworkIdentity>() == null ||
                    Object.FindFirstObjectByType<KaplaoGames.Server.LevelGridServer>() == null ||
                    Object.FindFirstObjectByType<KaplaoGames.Server.LevelSessionServer>() == null ||
                    Object.FindFirstObjectByType<KaplaoGames.Server.WorldLoadBootstrap>() == null ||
                    Object.FindFirstObjectByType<KaplaoGames.LevelScript.LevelScriptRuntime>() == null ||
                    Object.FindFirstObjectByType<NetworkStartPosition>() == null)
                {
                    throw new System.InvalidOperationException("SampleScene stripping removed a protected server manager or NetworkIdentity.");
                }

                if (Object.FindFirstObjectByType<Canvas>() != null ||
                    Object.FindFirstObjectByType<Camera>() != null ||
                    Object.FindFirstObjectByType<AudioListener>() != null)
                {
                    throw new System.InvalidOperationException("SampleScene stripping left Canvas/Camera/AudioListener behind.");
                }

                // Reopen empty/bootstrap without saving modified SampleScene.
                EditorSceneManager.OpenScene(ServerBootstrapScenePath, OpenSceneMode.Single);
                Debug.Log("[Stage5Verify] PASS 2: In-memory SampleScene stripping verified without mutating disk scene.");
            }

            var afterSnapshot = CaptureDirectorySnapshot("Assets/Resources");
            if (beforeSnapshot.Count != afterSnapshot.Count)
                throw new System.InvalidOperationException($"Resources file count mismatch after scope dispose: before={beforeSnapshot.Count}, after={afterSnapshot.Count}");

            foreach (var kv in beforeSnapshot)
            {
                if (!afterSnapshot.TryGetValue(kv.Key, out long afterLen) || afterLen != kv.Value)
                    throw new System.InvalidOperationException($"Resource mismatch after scope dispose for '{kv.Key}'.");
            }

            if (System.IO.Directory.Exists("Library/KaplaoServerBuildTempResources"))
                throw new System.InvalidOperationException("Temp backup folder was not cleaned up after scope dispose.");

            if (KaplaoServerBuildState.IsBuildingDedicatedServer)
                throw new System.InvalidOperationException("IsBuildingDedicatedServer flag stayed true after scope dispose.");

            Debug.Log($"[Stage5Verify] PASS 3: Assets/Resources 100% restored ({afterSnapshot.Count} files verified intact).");

            // 4. Verify subtarget detection & basic config/commands sanity.
            bool winServerSupported = KaplaoBuildManagerWindow.HasDedicatedServerSubtargetSupport(BuildTarget.StandaloneWindows64);
            bool linuxServerSupported = KaplaoBuildManagerWindow.HasDedicatedServerSubtargetSupport(BuildTarget.StandaloneLinux64);
            string helpOutput = DedicatedServerCommands.Execute("/help");
            if (string.IsNullOrWhiteSpace(helpOutput) || !helpOutput.Contains("/save"))
                throw new System.InvalidOperationException("DedicatedServerCommands /help check failed.");

            Debug.Log($"[Stage5Verify] PASS 4: SubtargetSupport(Win64={winServerSupported}, Linux64={linuxServerSupported}). All Stage 5 checks PASSED!");
        }

        [MenuItem("Kaplao/Server/Verify Client + Server Script Compilation")]
        public static void VerifyClientAndServerCompileBatch()
        {
            const string tempBaseDir = "Library/KaplaoCompileCheck";
            try
            {
                CompileVariant("Client_Win64", BuildTarget.StandaloneWindows64, BuildTargetGroup.Standalone, null, tempBaseDir + "/client_win64");
                CompileVariant("Server_Win64_KAPLAO_SERVER", BuildTarget.StandaloneWindows64, BuildTargetGroup.Standalone, new[] { "KAPLAO_SERVER" }, tempBaseDir + "/server_win64");

                if (BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.Android, BuildTarget.Android))
                    CompileVariant("Client_Android", BuildTarget.Android, BuildTargetGroup.Android, null, tempBaseDir + "/client_android");

                Debug.Log("[CompileVerify] All Client + KAPLAO_SERVER script compilations SUCCEEDED with 0 errors.");
            }
            finally
            {
                if (System.IO.Directory.Exists(tempBaseDir))
                    System.IO.Directory.Delete(tempBaseDir, recursive: true);
            }
        }

        static void CompileVariant(
            string label,
            BuildTarget target,
            BuildTargetGroup group,
            string[] extraDefines,
            string outputFolder)
        {
            if (System.IO.Directory.Exists(outputFolder))
                System.IO.Directory.Delete(outputFolder, recursive: true);
            System.IO.Directory.CreateDirectory(outputFolder);

            var settings = new ScriptCompilationSettings
            {
                target = target,
                group = group,
                extraScriptingDefines = extraDefines,
                options = ScriptCompilationOptions.None
            };

            ScriptCompilationResult result = PlayerBuildInterface.CompilePlayerScripts(settings, outputFolder);
            if (result.assemblies == null || result.assemblies.Count == 0)
                throw new System.InvalidOperationException($"[CompileVerify] Compilation FAILED for {label}.");

            Debug.Log($"[CompileVerify] PASS {label}: compiled {result.assemblies.Count} assemblies cleanly.");
        }

        static System.Collections.Generic.Dictionary<string, long> CaptureDirectorySnapshot(string rootDir)
        {
            var dict = new System.Collections.Generic.Dictionary<string, long>(System.StringComparer.OrdinalIgnoreCase);
            string[] files = System.IO.Directory.GetFiles(rootDir, "*", System.IO.SearchOption.AllDirectories);
            for (int i = 0; i < files.Length; i++)
            {
                string norm = files[i].Replace('\\', '/');
                dict[norm] = new System.IO.FileInfo(files[i]).Length;
            }
            return dict;
        }
    }
}
#endif
