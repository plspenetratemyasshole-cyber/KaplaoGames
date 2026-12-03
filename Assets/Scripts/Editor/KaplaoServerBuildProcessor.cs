#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using KaplaoGames.Client;
using KaplaoGames.DedicatedServer;
using KaplaoGames.LevelScript;
using KaplaoGames.Server;
using KaplaoGames.UI;
using Mirror;
using Newtonsoft.Json;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.SceneManagement;

namespace KaplaoGames.Editor
{
    public static class KaplaoServerBuildState
    {
        public static bool IsBuildingDedicatedServer { get; internal set; }
    }

    public sealed class KaplaoServerSceneBuildProcessor : IProcessSceneWithReport
    {
        public int callbackOrder => -100;

        static readonly HashSet<string> KnownClientRootNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "Canvas",
            "DeveloperChatCanvas",
            "EventSystem",
            "MainCamera",
            "Main Camera",
            "ParallaxBackground",
            "MobileControlsRoot",
            "GlobalLight2D",
            "Rotation",
            "UiFlyInPanelGroup"
        };

        public void OnProcessScene(Scene scene, BuildReport report)
        {
            if (!KaplaoServerBuildState.IsBuildingDedicatedServer)
                return;

            if (!string.Equals(scene.name, "SampleScene", StringComparison.OrdinalIgnoreCase))
                return;

            GameObject[] roots = scene.GetRootGameObjects();
            var protectedObjects = new HashSet<GameObject>();

            for (int i = 0; i < roots.Length; i++)
                CollectProtectedHierarchy(roots[i].transform, protectedObjects);

            int destroyedObjects = 0;
            int strippedComponents = 0;

            for (int i = 0; i < roots.Length; i++)
                StripClientObjectsRecursive(roots[i], protectedObjects, ref destroyedObjects);

            roots = scene.GetRootGameObjects();
            for (int i = 0; i < roots.Length; i++)
                StripRenderComponentsRecursive(roots[i], ref strippedComponents);

            Debug.Log(
                $"[KaplaoServerSceneBuildProcessor] Stripped SampleScene for dedicated server: " +
                $"destroyedObjects={destroyedObjects}, strippedRenderComponents={strippedComponents}, protectedObjects={protectedObjects.Count}.");
        }

        static void CollectProtectedHierarchy(Transform node, HashSet<GameObject> protectedObjects)
        {
            if (node == null)
                return;

            GameObject go = node.gameObject;
            if (IsServerProtectedObject(go))
            {
                Transform cursor = node;
                while (cursor != null)
                {
                    protectedObjects.Add(cursor.gameObject);
                    cursor = cursor.parent;
                }
            }

            for (int i = 0; i < node.childCount; i++)
                CollectProtectedHierarchy(node.GetChild(i), protectedObjects);
        }

        static bool IsServerProtectedObject(GameObject go)
        {
            if (go == null)
                return false;

            return go.GetComponent<NetworkIdentity>() != null ||
                   go.GetComponent<NetworkStartPosition>() != null ||
                   go.GetComponent<LevelGridServer>() != null ||
                   go.GetComponent<LevelSessionServer>() != null ||
                   go.GetComponent<WorldLoadBootstrap>() != null ||
                   go.GetComponent<LevelScriptRuntime>() != null ||
                   go.GetComponent<LevelGroupAnimator>() != null ||
                   go.GetComponent<LevelScriptTriggerBridge>() != null ||
                   go.GetComponent<ExecutorRuntime>() != null ||
                   go.GetComponent<KeyframeAnimator>() != null ||
                   go.GetComponent<PlayerDataSyncServer>() != null;
        }

        static void StripClientObjectsRecursive(
            GameObject go,
            HashSet<GameObject> protectedObjects,
            ref int destroyedCount)
        {
            if (go == null)
                return;

            Transform tr = go.transform;
            var children = new List<GameObject>(tr.childCount);
            for (int i = 0; i < tr.childCount; i++)
                children.Add(tr.GetChild(i).gameObject);

            for (int i = 0; i < children.Count; i++)
                StripClientObjectsRecursive(children[i], protectedObjects, ref destroyedCount);

            if (protectedObjects.Contains(go))
                return;

            if (IsPureClientObject(go))
            {
                UnityEngine.Object.DestroyImmediate(go);
                destroyedCount++;
            }
        }

        static bool IsPureClientObject(GameObject go)
        {
            if (go == null)
                return false;

            if (KnownClientRootNames.Contains(go.name))
                return true;

            if (go.GetComponent<Canvas>() != null ||
                go.GetComponent<EventSystem>() != null ||
                go.GetComponent<Camera>() != null ||
                go.GetComponent<AudioListener>() != null ||
                go.GetComponent<AudioSource>() != null ||
                go.GetComponent<ParallaxBackground>() != null ||
                go.GetComponent<ParticleSystem>() != null ||
                go.GetComponent<UiFlyInPanelGroup>() != null ||
                go.GetComponent<CreateModeRotationOverlay>() != null ||
                go.GetComponent<DeveloperChatManager>() != null)
            {
                return true;
            }

            // Catch 2D URP Light2D and UI scripts without hard dependency on optional assemblies.
            Component[] comps = go.GetComponents<Component>();
            for (int i = 0; i < comps.Length; i++)
            {
                Component comp = comps[i];
                if (comp == null)
                    continue;

                Type t = comp.GetType();
                string fullName = t.FullName ?? string.Empty;
                if (fullName == "UnityEngine.Rendering.Universal.Light2D" ||
                    fullName.StartsWith("KaplaoGames.UI.", StringComparison.Ordinal) ||
                    fullName.StartsWith("KaplaoGames.Client.", StringComparison.Ordinal))
                {
                    return true;
                }
            }

            return false;
        }

        static void StripRenderComponentsRecursive(GameObject go, ref int strippedCount)
        {
            if (go == null)
                return;

            Transform tr = go.transform;
            for (int i = 0; i < tr.childCount; i++)
                StripRenderComponentsRecursive(tr.GetChild(i).gameObject, ref strippedCount);

            Component[] components = go.GetComponents<Component>();
            for (int i = components.Length - 1; i >= 0; i--)
            {
                Component comp = components[i];
                if (comp == null || !IsStrippableVisualOrAudioComponent(comp))
                    continue;

                if (IsComponentRequiredBySibling(go, comp))
                {
                    if (comp is SpriteRenderer sr)
                    {
                        sr.sprite = null;
                        sr.enabled = false;
                    }
                    else if (comp is Renderer r)
                    {
                        r.enabled = false;
                    }
                    else if (comp is Behaviour b)
                    {
                        b.enabled = false;
                    }
                    continue;
                }

                UnityEngine.Object.DestroyImmediate(comp);
                strippedCount++;
            }
        }

        static bool IsStrippableVisualOrAudioComponent(Component comp)
        {
            if (comp is MeshRenderer ||
                comp is SpriteRenderer ||
                comp is Animator ||
                comp is CanvasRenderer ||
                comp is Light ||
                comp is Camera ||
                comp is AudioListener ||
                comp is AudioSource ||
                comp is ParticleSystem)
            {
                return true;
            }

            string fullName = comp.GetType().FullName ?? string.Empty;
            return fullName == "UnityEngine.Rendering.Universal.Light2D";
        }

        static bool IsComponentRequiredBySibling(GameObject go, Component target)
        {
            Type targetType = target.GetType();
            Component[] siblings = go.GetComponents<Component>();

            for (int i = 0; i < siblings.Length; i++)
            {
                Component sibling = siblings[i];
                if (sibling == null || sibling == target)
                    continue;

                Type siblingType = sibling.GetType();
                object[] attrs = siblingType.GetCustomAttributes(typeof(RequireComponent), inherit: true);
                for (int j = 0; j < attrs.Length; j++)
                {
                    if (!(attrs[j] is RequireComponent req))
                        continue;

                    if (MatchesRequiredType(req.m_Type0, targetType) ||
                        MatchesRequiredType(req.m_Type1, targetType) ||
                        MatchesRequiredType(req.m_Type2, targetType))
                    {
                        return true;
                    }
                }
            }

            return false;
        }

        static bool MatchesRequiredType(Type requiredType, Type targetType)
        {
            return requiredType != null && requiredType.IsAssignableFrom(targetType);
        }
    }

    [InitializeOnLoad]
    public static class KaplaoServerBuildRecovery
    {
        static KaplaoServerBuildRecovery()
        {
            EditorApplication.delayCall += () =>
            {
                if (!KaplaoServerBuildState.IsBuildingDedicatedServer)
                    KaplaoServerBuildScope.RestoreStrandedResourcesIfAny();
            };
        }
    }

    public sealed class KaplaoServerBuildScope : IDisposable
    {
        const string ResourcesFolder = "Assets/Resources";
        const string TempBackupFolder = "Library/KaplaoServerBuildTempResources";
        const string ManifestFileName = "restore_manifest.json";

        static readonly string[] ClientResourceEntries =
        {
            "KaplaoNicknameFontRegistry.asset",
            "BlockTextureCatalog.asset",
            "RunnerCharacterLibrary.asset",
            "KaplaoToggleButtonStyle.asset",
            "UI"
        };

        sealed class MovedEntry
        {
            public string originalPath;
            public string tempPath;
            public string originalMetaPath;
            public string tempMetaPath;
            public bool isDirectory;
        }

        readonly List<MovedEntry> movedEntries = new List<MovedEntry>();
        readonly EditorBuildSettingsScene[] originalBuildScenes;
        readonly string originalStandaloneDefines;
        readonly string originalServerDefines;
        readonly StandaloneBuildSubtarget originalSubtarget;
        bool disposed;

        public int MovedResourceCount => movedEntries.Count;

        public KaplaoServerBuildScope(bool enterServerBuildFlag = true)
        {
            RestoreStrandedResourcesIfAny();

            originalBuildScenes = EditorBuildSettings.scenes;
            originalStandaloneDefines = PlayerSettings.GetScriptingDefineSymbols(NamedBuildTarget.Standalone);
            originalServerDefines = PlayerSettings.GetScriptingDefineSymbols(NamedBuildTarget.Server);
            originalSubtarget = EditorUserBuildSettings.standaloneBuildSubtarget;

            if (enterServerBuildFlag)
                KaplaoServerBuildState.IsBuildingDedicatedServer = true;

            try
            {
                MoveHeavyClientResourcesOut();
            }
            catch
            {
                Dispose();
                throw;
            }
        }

        public void SetBuildScenes(string[] scenePaths)
        {
            var list = new List<EditorBuildSettingsScene>(scenePaths.Length);
            for (int i = 0; i < scenePaths.Length; i++)
            {
                if (!string.IsNullOrWhiteSpace(scenePaths[i]))
                    list.Add(new EditorBuildSettingsScene(scenePaths[i], true));
            }
            EditorBuildSettings.scenes = list.ToArray();
        }

        public void EnsureServerDefineSymbols()
        {
            AddDefine(NamedBuildTarget.Standalone, "KAPLAO_SERVER");
            AddDefine(NamedBuildTarget.Server, "KAPLAO_SERVER");
        }

        static void AddDefine(NamedBuildTarget target, string symbol)
        {
            string current = PlayerSettings.GetScriptingDefineSymbols(target) ?? string.Empty;
            var list = new List<string>(current.Split(new[] { ';' }, StringSplitOptions.RemoveEmptyEntries));
            for (int i = 0; i < list.Count; i++)
            {
                if (string.Equals(list[i].Trim(), symbol, StringComparison.Ordinal))
                    return;
            }

            list.Add(symbol);
            PlayerSettings.SetScriptingDefineSymbols(target, string.Join(";", list));
        }

        public static void RemoveDefineFromClientTargets(string symbol = "KAPLAO_SERVER")
        {
            RemoveDefine(NamedBuildTarget.Standalone, symbol);
            RemoveDefine(NamedBuildTarget.Android, symbol);
        }

        static void RemoveDefine(NamedBuildTarget target, string symbol)
        {
            string current = PlayerSettings.GetScriptingDefineSymbols(target) ?? string.Empty;
            string[] parts = current.Split(new[] { ';' }, StringSplitOptions.RemoveEmptyEntries);
            var kept = new List<string>(parts.Length);
            bool changed = false;

            for (int i = 0; i < parts.Length; i++)
            {
                string trimmed = parts[i].Trim();
                if (string.Equals(trimmed, symbol, StringComparison.Ordinal))
                {
                    changed = true;
                    continue;
                }
                if (!string.IsNullOrEmpty(trimmed))
                    kept.Add(trimmed);
            }

            if (changed)
                PlayerSettings.SetScriptingDefineSymbols(target, string.Join(";", kept));
        }

        void MoveHeavyClientResourcesOut()
        {
            if (Directory.Exists(TempBackupFolder))
                Directory.Delete(TempBackupFolder, recursive: true);

            Directory.CreateDirectory(TempBackupFolder);

            for (int i = 0; i < ClientResourceEntries.Length; i++)
            {
                string relativeName = ClientResourceEntries[i];
                string sourcePath = Path.Combine(ResourcesFolder, relativeName);
                string sourceMeta = sourcePath + ".meta";
                bool isDir = Directory.Exists(sourcePath);
                bool isFile = !isDir && File.Exists(sourcePath);

                if (!isDir && !isFile)
                    continue;

                string destPath = Path.Combine(TempBackupFolder, relativeName);
                string destMeta = destPath + ".meta";

                string destParent = Path.GetDirectoryName(destPath);
                if (!string.IsNullOrEmpty(destParent))
                    Directory.CreateDirectory(destParent);

                if (isDir)
                    MoveDirectorySafe(sourcePath, destPath);
                else
                    MoveFileSafe(sourcePath, destPath);

                bool movedMeta = false;
                if (File.Exists(sourceMeta))
                {
                    MoveFileSafe(sourceMeta, destMeta);
                    movedMeta = true;
                }

                movedEntries.Add(new MovedEntry
                {
                    originalPath = sourcePath,
                    tempPath = destPath,
                    originalMetaPath = movedMeta ? sourceMeta : string.Empty,
                    tempMetaPath = movedMeta ? destMeta : string.Empty,
                    isDirectory = isDir
                });
            }

            WriteManifest(movedEntries);

            if (movedEntries.Count > 0)
                AssetDatabase.Refresh(ImportAssetOptions.ForceUpdate);
        }

        public void Dispose()
        {
            if (disposed)
                return;

            disposed = true;
            Exception restoreError = null;

            try
            {
                RestoreMovedEntries(movedEntries);
                movedEntries.Clear();
            }
            catch (Exception ex)
            {
                restoreError = ex;
            }
            finally
            {
                KaplaoServerBuildState.IsBuildingDedicatedServer = false;

                try { EditorBuildSettings.scenes = originalBuildScenes; } catch { /* ignore */ }
                try { PlayerSettings.SetScriptingDefineSymbols(NamedBuildTarget.Standalone, originalStandaloneDefines); } catch { /* ignore */ }
                try { PlayerSettings.SetScriptingDefineSymbols(NamedBuildTarget.Server, originalServerDefines); } catch { /* ignore */ }
                try { EditorUserBuildSettings.standaloneBuildSubtarget = originalSubtarget; } catch { /* ignore */ }

                try
                {
                    AssetDatabase.Refresh(ImportAssetOptions.ForceUpdate);
                }
                catch
                {
                    // Ignore refresh failure if shutting down.
                }
            }

            if (restoreError != null)
                Debug.LogError($"[KaplaoServerBuildScope] Failed to restore some resources: {restoreError}");
        }

        public static void RestoreStrandedResourcesIfAny()
        {
            if (!Directory.Exists(TempBackupFolder))
                return;

            string manifestPath = Path.Combine(TempBackupFolder, ManifestFileName);
            var entries = new List<MovedEntry>();

            if (File.Exists(manifestPath))
            {
                try
                {
                    string json = File.ReadAllText(manifestPath);
                    entries = JsonConvert.DeserializeObject<List<MovedEntry>>(json) ?? new List<MovedEntry>();
                }
                catch
                {
                    entries = new List<MovedEntry>();
                }
            }

            if (entries.Count == 0)
            {
                for (int i = 0; i < ClientResourceEntries.Length; i++)
                {
                    string name = ClientResourceEntries[i];
                    string tempPath = Path.Combine(TempBackupFolder, name);
                    string origPath = Path.Combine(ResourcesFolder, name);
                    bool isDir = Directory.Exists(tempPath);
                    bool isFile = !isDir && File.Exists(tempPath);
                    if (!isDir && !isFile)
                        continue;

                    string tempMeta = tempPath + ".meta";
                    string origMeta = origPath + ".meta";
                    entries.Add(new MovedEntry
                    {
                        originalPath = origPath,
                        tempPath = tempPath,
                        originalMetaPath = File.Exists(tempMeta) ? origMeta : string.Empty,
                        tempMetaPath = File.Exists(tempMeta) ? tempMeta : string.Empty,
                        isDirectory = isDir
                    });
                }
            }

            if (entries.Count > 0)
            {
                Debug.LogWarning($"[KaplaoServerBuildScope] Restoring {entries.Count} stranded resource(s) from '{TempBackupFolder}'...");
                RestoreMovedEntries(entries);
                AssetDatabase.Refresh(ImportAssetOptions.ForceUpdate);
            }
            else
            {
                try { Directory.Delete(TempBackupFolder, recursive: true); } catch { /* ignore */ }
            }
        }

        static void RestoreMovedEntries(List<MovedEntry> entries)
        {
            if (entries == null || entries.Count == 0)
                return;

            Directory.CreateDirectory(ResourcesFolder);

            for (int i = 0; i < entries.Count; i++)
            {
                MovedEntry entry = entries[i];
                if (entry == null)
                    continue;

                if (entry.isDirectory)
                {
                    if (Directory.Exists(entry.tempPath) && !Directory.Exists(entry.originalPath))
                        MoveDirectorySafe(entry.tempPath, entry.originalPath);
                }
                else
                {
                    if (File.Exists(entry.tempPath) && !File.Exists(entry.originalPath))
                        MoveFileSafe(entry.tempPath, entry.originalPath);
                }

                if (!string.IsNullOrEmpty(entry.tempMetaPath) &&
                    File.Exists(entry.tempMetaPath) &&
                    !File.Exists(entry.originalMetaPath))
                {
                    MoveFileSafe(entry.tempMetaPath, entry.originalMetaPath);
                }
            }

            try
            {
                string manifestPath = Path.Combine(TempBackupFolder, ManifestFileName);
                if (File.Exists(manifestPath))
                    File.Delete(manifestPath);

                if (Directory.Exists(TempBackupFolder) &&
                    Directory.GetFileSystemEntries(TempBackupFolder).Length == 0)
                {
                    Directory.Delete(TempBackupFolder, recursive: true);
                }
            }
            catch
            {
                // Ignore temp cleanup failure.
            }
        }

        static void WriteManifest(List<MovedEntry> entries)
        {
            try
            {
                string manifestPath = Path.Combine(TempBackupFolder, ManifestFileName);
                File.WriteAllText(manifestPath, JsonConvert.SerializeObject(entries, Formatting.Indented));
            }
            catch
            {
                // Best effort.
            }
        }

        static void MoveFileSafe(string src, string dst)
        {
            if (File.Exists(dst))
                File.Delete(dst);
            File.Move(src, dst);
        }

        static void MoveDirectorySafe(string src, string dst)
        {
            if (Directory.Exists(dst))
                Directory.Delete(dst, recursive: true);
            Directory.Move(src, dst);
        }

        public static void PostProcessServerBuildOutput(string outputExePath, bool isLinux)
        {
            if (string.IsNullOrWhiteSpace(outputExePath))
                return;

            string buildDir = Path.GetDirectoryName(outputExePath);
            string exeFileName = Path.GetFileName(outputExePath);
            if (string.IsNullOrEmpty(buildDir) || !Directory.Exists(buildDir))
                return;

            // Remove *_Data/StreamingAssets (cuts ~89 MB of client sounds).
            try
            {
                string[] dataDirs = Directory.GetDirectories(buildDir, "*_Data");
                for (int i = 0; i < dataDirs.Length; i++)
                {
                    string streamingDir = Path.Combine(dataDirs[i], "StreamingAssets");
                    if (Directory.Exists(streamingDir))
                    {
                        Directory.Delete(streamingDir, recursive: true);
                        Debug.Log($"[KaplaoServerBuildScope] Removed StreamingAssets from server build: '{streamingDir}'.");
                    }
                }
            }
            catch (Exception ex)
            {
                Debug.LogWarning($"[KaplaoServerBuildScope] Could not remove StreamingAssets: {ex.Message}");
            }

            // Write default server_config.json only if one does not already exist in output directory.
            string configPath = Path.Combine(buildDir, "server_config.json");
            if (!File.Exists(configPath))
            {
                var defaultCfg = new DedicatedServerConfig();
                defaultCfg.SaveToFile(out _, configPath);
            }

            if (isLinux)
            {
                string shPath = Path.Combine(buildDir, "start_server.sh");
                string shContent =
                    "#!/usr/bin/env bash\n" +
                    "DIR=\"$(cd \"$(dirname \"${BASH_SOURCE[0]}\")\" && pwd)\"\n" +
                    "echo \"============================================\"\n" +
                    "echo \"  Kaplao Dedicated Server\"\n" +
                    "echo \"  Web Dashboard: http://127.0.0.1:8080\"\n" +
                    "echo \"============================================\"\n" +
                    $"chmod +x \"$DIR/{exeFileName}\" 2>/dev/null || true\n" +
                    $"exec \"$DIR/{exeFileName}\" -batchmode -nographics -logFile - \"$@\"\n";
                File.WriteAllText(shPath, shContent, new System.Text.UTF8Encoding(encoderShouldEmitUTF8Identifier: false));
                TryChmodExecutable(shPath);
                if (File.Exists(outputExePath))
                    TryChmodExecutable(outputExePath);
            }
            else
            {
                string batPath = Path.Combine(buildDir, "start_server.bat");
                string batContent =
                    "@echo off\r\n" +
                    "title Kaplao Dedicated Server\r\n" +
                    "echo ============================================\r\n" +
                    "echo   Kaplao Dedicated Server\r\n" +
                    "echo   Web Dashboard: http://127.0.0.1:8080\r\n" +
                    "echo   Tip: pass --open-ui to open browser\r\n" +
                    "echo ============================================\r\n" +
                    $"\"%~dp0{exeFileName}\" -batchmode -nographics -logFile - %*\r\n" +
                    "echo.\r\n" +
                    "echo Server exited with code %ERRORLEVEL%.\r\n" +
                    "pause\r\n";
                File.WriteAllText(batPath, batContent, System.Text.Encoding.ASCII);
            }
        }

        static void TryChmodExecutable(string path)
        {
            try
            {
                Type unixModeType = typeof(File).Assembly.GetType("System.IO.UnixFileMode");
                if (unixModeType == null)
                    return;

                MethodInfo setMode = typeof(File).GetMethod("SetUnixFileMode", new[] { typeof(string), unixModeType });
                if (setMode == null)
                    return;

                // UserRead|UserWrite|UserExecute|GroupRead|GroupExecute|OtherRead|OtherExecute (0755 = 493)
                object mode = Enum.ToObject(unixModeType, 493);
                setMode.Invoke(null, new[] { path, mode });
            }
            catch
            {
                // Ignore on platforms where UnixFileMode is unsupported.
            }
        }
    }
}
#endif
