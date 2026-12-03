#if UNITY_EDITOR
using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace KaplaoGames.Editor
{
    public sealed class KaplaoBuildManagerWindow : EditorWindow
    {
        enum BuildPreset
        {
            PcClient = 0,
            MobileAndroid = 1,
            DedicatedServer = 2
        }

        enum ServerOsTarget
        {
            Windows64 = 0,
            Linux64 = 1
        }

        const string MainMenuScenePath = "Assets/Scenes/MainMenu.unity";
        const string SampleScenePath = "Assets/Scenes/SampleScene.unity";
        const string ServerBootstrapScenePath = "Assets/Scenes/ServerBootstrap.unity";

        BuildPreset activePreset = BuildPreset.DedicatedServer;
        ServerOsTarget serverOs = ServerOsTarget.Windows64;
        bool androidBuildAppBundle;
        bool developmentBuild;

        string pcOutputPath = "Builds/PC/KaplaoGames.exe";
        string androidOutputPath = "Builds/Android/KaplaoGames.apk";
        string winServerOutputPath = "Builds/Server/Windows/KaplaoServer.exe";
        string linuxServerOutputPath = "Builds/Server/Linux/KaplaoServer.x86_64";

        string lastBuildSummary = string.Empty;
        MessageType lastBuildSummaryType = MessageType.Info;

        [MenuItem("Kaplao/Build Manager")]
        public static void ShowWindow()
        {
            var window = GetWindow<KaplaoBuildManagerWindow>("Kaplao Build Manager");
            window.minSize = new Vector2(520f, 520f);
            window.Show();
        }

        void OnGUI()
        {
            GUILayout.Space(8);
            EditorGUILayout.LabelField("Kaplao Build Manager", EditorStyles.boldLabel);
            EditorGUILayout.LabelField("Unified builder for PC Client, Android Client, and Headless Dedicated Server.", EditorStyles.miniLabel);
            GUILayout.Space(8);

            activePreset = (BuildPreset)GUILayout.Toolbar(
                (int)activePreset,
                new[] { "PC Client (Win64)", "Mobile Client (Android)", "Dedicated Server (Headless)" },
                GUILayout.Height(28));

            GUILayout.Space(12);

            switch (activePreset)
            {
                case BuildPreset.PcClient:
                    DrawPcClientTab();
                    break;
                case BuildPreset.MobileAndroid:
                    DrawAndroidTab();
                    break;
                case BuildPreset.DedicatedServer:
                    DrawDedicatedServerTab();
                    break;
            }

            GUILayout.Space(12);
            developmentBuild = EditorGUILayout.ToggleLeft("Development Build", developmentBuild);

            GUILayout.Space(10);
            DrawQuickUtilities();

            if (!string.IsNullOrEmpty(lastBuildSummary))
            {
                GUILayout.Space(12);
                EditorGUILayout.HelpBox(lastBuildSummary, lastBuildSummaryType);
            }
        }

        void DrawPcClientTab()
        {
            EditorGUILayout.BeginVertical("box");
            EditorGUILayout.LabelField("PC Client (Windows x64)", EditorStyles.boldLabel);
            EditorGUILayout.HelpBox(
                "Scenes: MainMenu.unity + SampleScene.unity\n" +
                "KAPLAO_SERVER define will be removed so Listen-Server / Client modes work normally.",
                MessageType.None);

            pcOutputPath = DrawOutputPathField("Output (.exe)", pcOutputPath, "exe");

            bool supported = BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.Standalone, BuildTarget.StandaloneWindows64);
            if (!supported)
                EditorGUILayout.HelpBox("Windows Standalone support module is not installed in this Unity Editor.", MessageType.Warning);

            GUILayout.Space(6);
            GUI.enabled = supported;
            if (GUILayout.Button("Build PC Client (Windows x64)", GUILayout.Height(34)))
                BuildPcClient();
            GUI.enabled = true;
            EditorGUILayout.EndVertical();
        }

        void DrawAndroidTab()
        {
            EditorGUILayout.BeginVertical("box");
            EditorGUILayout.LabelField("Mobile Client (Android APK / AAB)", EditorStyles.boldLabel);
            EditorGUILayout.HelpBox(
                "Scenes: MainMenu.unity + SampleScene.unity\n" +
                "KAPLAO_SERVER define will be removed.",
                MessageType.None);

            bool prevAab = androidBuildAppBundle;
            androidBuildAppBundle = EditorGUILayout.Toggle("Build App Bundle (.aab)", androidBuildAppBundle);
            if (prevAab != androidBuildAppBundle)
            {
                androidOutputPath = androidBuildAppBundle
                    ? Path.ChangeExtension(androidOutputPath, ".aab")
                    : Path.ChangeExtension(androidOutputPath, ".apk");
            }

            androidOutputPath = DrawOutputPathField(
                androidBuildAppBundle ? "Output (.aab)" : "Output (.apk)",
                androidOutputPath,
                androidBuildAppBundle ? "aab" : "apk");

            bool supported = BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.Android, BuildTarget.Android);
            if (!supported)
                EditorGUILayout.HelpBox("Android Build Support module is not installed in this Unity Editor.", MessageType.Warning);

            GUILayout.Space(6);
            GUI.enabled = supported;
            if (GUILayout.Button(androidBuildAppBundle ? "Build Android AAB" : "Build Android APK", GUILayout.Height(34)))
                BuildAndroidClient();
            GUI.enabled = true;
            EditorGUILayout.EndVertical();
        }

        void DrawDedicatedServerTab()
        {
            EditorGUILayout.BeginVertical("box");
            EditorGUILayout.LabelField("Dedicated Server (Headless + Web Panel)", EditorStyles.boldLabel);

            serverOs = (ServerOsTarget)EditorGUILayout.EnumPopup("Server Platform", serverOs);
            BuildTarget target = serverOs == ServerOsTarget.Linux64
                ? BuildTarget.StandaloneLinux64
                : BuildTarget.StandaloneWindows64;

            if (serverOs == ServerOsTarget.Linux64)
                linuxServerOutputPath = DrawOutputPathField("Output (.x86_64)", linuxServerOutputPath, "x86_64");
            else
                winServerOutputPath = DrawOutputPathField("Output (.exe)", winServerOutputPath, "exe");

            bool targetSupported = BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.Standalone, target);
            bool nativeServerSubtarget = HasDedicatedServerSubtargetSupport(target);

            if (!targetSupported)
            {
                EditorGUILayout.HelpBox(
                    $"Build target '{target}' is not installed in this Unity Editor.",
                    MessageType.Error);
            }
            else if (nativeServerSubtarget)
            {
                EditorGUILayout.HelpBox(
                    "Build Subtarget: Native Dedicated Server (StandaloneBuildSubtarget.Server).\n" +
                    "Scenes: ServerBootstrap.unity + SampleScene.unity (NO MainMenu).\n" +
                    "Heavy client Resources (~1.3 GB) & StreamingAssets (~89 MB) are automatically stripped safely.",
                    MessageType.Info);
            }
            else
            {
                EditorGUILayout.HelpBox(
                    "Build Subtarget: Headless Standalone Fallback (StandaloneBuildSubtarget.Player + KAPLAO_SERVER + -batchmode -nographics).\n" +
                    "Dedicated Server Build Support module is not installed for this OS; fallback builds an identical headless binary via start_server script.\n" +
                    "Scenes: ServerBootstrap.unity + SampleScene.unity (NO MainMenu).\n" +
                    "Heavy client Resources (~1.3 GB) & StreamingAssets (~89 MB) are automatically stripped safely.",
                    MessageType.Warning);
            }

            bool bootstrapExists = File.Exists(ServerBootstrapScenePath);
            EditorGUILayout.LabelField(
                "ServerBootstrap.unity:",
                bootstrapExists ? "Ready" : "Missing (will be auto-created before build)");

            GUILayout.Space(6);
            GUI.enabled = targetSupported;
            if (GUILayout.Button($"Build Dedicated Server ({serverOs})", GUILayout.Height(36)))
                BuildDedicatedServer(serverOs);
            GUI.enabled = true;
            EditorGUILayout.EndVertical();
        }

        void DrawQuickUtilities()
        {
            EditorGUILayout.BeginVertical("box");
            EditorGUILayout.LabelField("Utilities & Editor Testing", EditorStyles.boldLabel);

            EditorGUILayout.BeginHorizontal();
            if (GUILayout.Button("Create / Update ServerBootstrap Scene"))
            {
                if (DedicatedServerSceneSetup.CreateOrUpdateServerBootstrapScene(interactive: true))
                {
                    lastBuildSummary = $"Created/updated '{ServerBootstrapScenePath}'.";
                    lastBuildSummaryType = MessageType.Info;
                }
            }

            if (GUILayout.Button("Open ServerBootstrap (Test in Editor)"))
            {
                if (!File.Exists(ServerBootstrapScenePath))
                    DedicatedServerSceneSetup.CreateOrUpdateServerBootstrapScene(interactive: false);

                if (EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                {
                    EditorSceneManager.OpenScene(ServerBootstrapScenePath, OpenSceneMode.Single);
                    lastBuildSummary =
                        "Opened ServerBootstrap.unity. Press Play in Unity Editor to run the Dedicated Server locally and open http://127.0.0.1:8080 in your browser.";
                    lastBuildSummaryType = MessageType.Info;
                }
            }
            EditorGUILayout.EndHorizontal();

            if (GUILayout.Button("Verify / Restore Stranded Resources"))
            {
                KaplaoServerBuildScope.RestoreStrandedResourcesIfAny();
                lastBuildSummary = "Verified Assets/Resources integrity (no stranded build backups remain).";
                lastBuildSummaryType = MessageType.Info;
            }

            EditorGUILayout.EndVertical();
        }

        string DrawOutputPathField(string label, string currentPath, string extension)
        {
            EditorGUILayout.BeginHorizontal();
            string next = EditorGUILayout.TextField(label, currentPath);
            if (GUILayout.Button("...", GUILayout.Width(32)))
            {
                string dir = Path.GetDirectoryName(next);
                string file = Path.GetFileName(next);
                string chosen = EditorUtility.SaveFilePanel("Select Build Output", dir, file, extension);
                if (!string.IsNullOrEmpty(chosen))
                    next = chosen;
            }
            EditorGUILayout.EndHorizontal();
            return next;
        }

        void BuildPcClient()
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                return;

            KaplaoServerBuildScope.RestoreStrandedResourcesIfAny();
            KaplaoServerBuildState.IsBuildingDedicatedServer = false;
            KaplaoServerBuildScope.RemoveDefineFromClientTargets("KAPLAO_SERVER");

            string fullOut = Path.GetFullPath(pcOutputPath);
            Directory.CreateDirectory(Path.GetDirectoryName(fullOut));

            EditorUserBuildSettings.SwitchActiveBuildTarget(BuildTargetGroup.Standalone, BuildTarget.StandaloneWindows64);
            EditorUserBuildSettings.standaloneBuildSubtarget = StandaloneBuildSubtarget.Player;

            var options = new BuildPlayerOptions
            {
                scenes = new[] { MainMenuScenePath, SampleScenePath },
                locationPathName = fullOut,
                target = BuildTarget.StandaloneWindows64,
                subtarget = (int)StandaloneBuildSubtarget.Player,
                options = developmentBuild ? BuildOptions.Development : BuildOptions.None
            };

            BuildReport report = BuildPipeline.BuildPlayer(options);
            RecordBuildResult("PC Client (Win64)", report, Path.GetDirectoryName(fullOut));
        }

        void BuildAndroidClient()
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                return;

            KaplaoServerBuildScope.RestoreStrandedResourcesIfAny();
            KaplaoServerBuildState.IsBuildingDedicatedServer = false;
            KaplaoServerBuildScope.RemoveDefineFromClientTargets("KAPLAO_SERVER");

            string fullOut = Path.GetFullPath(androidOutputPath);
            Directory.CreateDirectory(Path.GetDirectoryName(fullOut));

            EditorUserBuildSettings.SwitchActiveBuildTarget(BuildTargetGroup.Android, BuildTarget.Android);
            EditorUserBuildSettings.buildAppBundle = androidBuildAppBundle;

            var options = new BuildPlayerOptions
            {
                scenes = new[] { MainMenuScenePath, SampleScenePath },
                locationPathName = fullOut,
                target = BuildTarget.Android,
                options = developmentBuild ? BuildOptions.Development : BuildOptions.None
            };

            BuildReport report = BuildPipeline.BuildPlayer(options);
            RecordBuildResult("Android Client", report, fullOut, singleFileOnly: true);
        }

        void BuildDedicatedServer(ServerOsTarget osTarget)
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                return;

            bool isLinux = osTarget == ServerOsTarget.Linux64;
            BuildTarget target = isLinux ? BuildTarget.StandaloneLinux64 : BuildTarget.StandaloneWindows64;
            string rawPath = isLinux ? linuxServerOutputPath : winServerOutputPath;
            string fullOut = Path.GetFullPath(rawPath);
            string buildDir = Path.GetDirectoryName(fullOut);
            Directory.CreateDirectory(buildDir);

            // Ensure ServerBootstrap.unity exists and is up to date.
            if (!File.Exists(ServerBootstrapScenePath))
            {
                if (!DedicatedServerSceneSetup.CreateOrUpdateServerBootstrapScene(interactive: false))
                {
                    lastBuildSummary = "Failed to create ServerBootstrap.unity.";
                    lastBuildSummaryType = MessageType.Error;
                    return;
                }
            }

            bool useNativeServerSubtarget = HasDedicatedServerSubtargetSupport(target);
            StandaloneBuildSubtarget subtarget = useNativeServerSubtarget
                ? StandaloneBuildSubtarget.Server
                : StandaloneBuildSubtarget.Player;

            BuildReport report = null;
            using (var scope = new KaplaoServerBuildScope(enterServerBuildFlag: true))
            {
                scope.SetBuildScenes(new[] { ServerBootstrapScenePath, SampleScenePath });
                scope.EnsureServerDefineSymbols();

                EditorUserBuildSettings.SwitchActiveBuildTarget(BuildTargetGroup.Standalone, target);
                EditorUserBuildSettings.standaloneBuildSubtarget = subtarget;

                var options = new BuildPlayerOptions
                {
                    scenes = new[] { ServerBootstrapScenePath, SampleScenePath },
                    locationPathName = fullOut,
                    target = target,
                    subtarget = (int)subtarget,
                    extraScriptingDefines = new[] { "KAPLAO_SERVER" },
                    options = developmentBuild ? BuildOptions.Development : BuildOptions.None
                };

                report = BuildPipeline.BuildPlayer(options);
            }

            if (report != null && report.summary.result == BuildResult.Succeeded)
                KaplaoServerBuildScope.PostProcessServerBuildOutput(fullOut, isLinux);

            RecordBuildResult(
                $"Dedicated Server ({osTarget}, {(useNativeServerSubtarget ? "Native Server Subtarget" : "Headless Standalone Fallback")})",
                report,
                buildDir);
        }

        void RecordBuildResult(string label, BuildReport report, string sizeTargetPath, bool singleFileOnly = false)
        {
            if (report == null)
            {
                lastBuildSummary = $"{label}: Build cancelled or returned null report.";
                lastBuildSummaryType = MessageType.Error;
                return;
            }

            double sizeMb = CalculateSizeMb(sizeTargetPath, singleFileOnly);
            if (report.summary.result == BuildResult.Succeeded)
            {
                lastBuildSummary =
                    $"{label} SUCCEEDED!\n" +
                    $"Output: {sizeTargetPath}\n" +
                    $"Total Size: {sizeMb:F1} MB (duration {report.summary.totalTime.TotalSeconds:F1}s, errors={report.summary.totalErrors}, warnings={report.summary.totalWarnings})";
                lastBuildSummaryType = MessageType.Info;
                Debug.Log($"[KaplaoBuildManager] {lastBuildSummary.Replace('\n', ' ')}");
            }
            else
            {
                lastBuildSummary =
                    $"{label} FAILED ({report.summary.result}).\n" +
                    $"Errors: {report.summary.totalErrors}, Warnings: {report.summary.totalWarnings}. See Console for details.";
                lastBuildSummaryType = MessageType.Error;
                Debug.LogError($"[KaplaoBuildManager] {lastBuildSummary}");
            }
        }

        static double CalculateSizeMb(string path, bool singleFileOnly)
        {
            try
            {
                if (singleFileOnly)
                    return File.Exists(path) ? new FileInfo(path).Length / (1024.0 * 1024.0) : 0.0;

                if (!Directory.Exists(path))
                    return 0.0;

                long total = 0;
                string[] files = Directory.GetFiles(path, "*", SearchOption.AllDirectories);
                for (int i = 0; i < files.Length; i++)
                    total += new FileInfo(files[i]).Length;

                return total / (1024.0 * 1024.0);
            }
            catch
            {
                return 0.0;
            }
        }

        public static bool HasDedicatedServerSubtargetSupport(BuildTarget target)
        {
            if (!BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.Standalone, target))
                return false;

            string contents = EditorApplication.applicationContentsPath;
            string playbackEngines = Path.Combine(contents, "PlaybackEngines");
            if (!Directory.Exists(playbackEngines))
                return false;

            if (target == BuildTarget.StandaloneLinux64)
            {
                string linuxVariations = Path.Combine(playbackEngines, "LinuxStandaloneSupport", "Variations");
                return HasAnyDirectoryMatching(linuxVariations, "linux64_server*");
            }

            if (target == BuildTarget.StandaloneWindows64)
            {
                string winVariations = Path.Combine(playbackEngines, "windowsstandalonesupport", "Variations");
                return HasAnyDirectoryMatching(winVariations, "win64_server*");
            }

            return false;
        }

        static bool HasAnyDirectoryMatching(string root, string pattern)
        {
            if (!Directory.Exists(root))
                return false;

            try
            {
                return Directory.GetDirectories(root, pattern).Length > 0;
            }
            catch
            {
                return false;
            }
        }
    }
}
#endif
