using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using KaplaoGames.Server;
using KaplaoGames.Shared;
using Mirror;
using UnityEngine;

namespace KaplaoGames.DedicatedServer
{
    [DisallowMultipleComponent]
    public sealed class DedicatedServerAutoSave : MonoBehaviour
    {
        public sealed class BackupInfo
        {
            public string fileName;
            public long sizeBytes;
            public string createdUtc;
        }

        public static DedicatedServerAutoSave Instance { get; private set; }

        float nextAutoSaveTime;
        bool cancelKeyRegistered;
        bool quitSaveCompleted;

        public string LastAutoSaveUtc { get; private set; } = string.Empty;
        public string LastError { get; private set; } = string.Empty;

        void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(this);
                return;
            }

            Instance = this;
            ResetAutoSaveTimer();
            RegisterCancelKeyHandler();
        }

        void OnDestroy()
        {
            UnregisterCancelKeyHandler();
            if (Instance == this)
                Instance = null;
        }

        void OnApplicationQuit()
        {
            if (quitSaveCompleted)
                return;

            quitSaveCompleted = true;
            if (DedicatedServerRuntime.IsDedicatedServerActive &&
                NetworkServer.active &&
                WorldSession.HasActiveWorld &&
                !WorldSession.IsBrowsePlaySession)
            {
                if (SaveNow(createBackup: false, out string error, preserveRunningScript: false))
                    DedicatedServerLogBuffer.LogInfo($"Saved world '{WorldSession.ActiveWorldName}' on application quit.");
                else if (!string.IsNullOrEmpty(error))
                    DedicatedServerLogBuffer.LogWarn($"Save on quit failed: {error}");
            }
        }

        void Update()
        {
            DedicatedServerRuntime runtime = DedicatedServerRuntime.Instance;
            if (runtime == null || !DedicatedServerRuntime.IsDedicatedServerActive)
                return;

            DedicatedServerConfig config = runtime.ActiveConfig;
            if (config == null || !config.autoSaveEnabled)
                return;

            if (!NetworkServer.active || !WorldSession.HasActiveWorld || WorldSession.IsBrowsePlaySession)
                return;

            if (Time.unscaledTime < nextAutoSaveTime)
                return;

            ResetAutoSaveTimer();
            if (SaveNow(createBackup: true, out string error, preserveRunningScript: true))
                DedicatedServerLogBuffer.LogInfo($"Auto-saved world '{WorldSession.ActiveWorldName}'.");
            else
                DedicatedServerLogBuffer.LogWarn($"Auto-save failed: {error}");
        }

        public void ResetAutoSaveTimer()
        {
            int minutes = 5;
            if (DedicatedServerRuntime.Instance != null && DedicatedServerRuntime.Instance.ActiveConfig != null)
                minutes = Mathf.Max(1, DedicatedServerRuntime.Instance.ActiveConfig.autoSaveIntervalMinutes);

            nextAutoSaveTime = Time.unscaledTime + minutes * 60f;
        }

        public void MarkQuitSaved()
        {
            quitSaveCompleted = true;
        }

        public bool SaveNow(bool createBackup, out string error, bool preserveRunningScript = true)
        {
            error = null;
            if (!WorldSession.HasActiveWorld)
            {
                error = "No active world is loaded.";
                LastError = error;
                return false;
            }

            if (WorldSession.IsBrowsePlaySession)
            {
                error = "Cannot save a browse-play temporary session.";
                LastError = error;
                return false;
            }

            LevelSessionServer session = LevelSessionServer.Instance;
            bool wasScriptRunning = session != null && session.ScriptRunning;
            string runningScriptSource = wasScriptRunning ? session.LevelScript : null;

            if (!WorldSaveService.TrySaveActiveWorldFromGrid(out error))
            {
                LastError = error ?? "Unknown save error.";
                return false;
            }

            string worldName = WorldSession.ActiveWorldName;
            if (createBackup)
            {
                if (!CreateBackupZip(worldName, out string backupError))
                {
                    LastError = backupError;
                    error = $"World saved, but backup failed: {backupError}";
                    if (preserveRunningScript && wasScriptRunning && session != null)
                        session.ServerTryStartScript(runningScriptSource, out _);
                    return false;
                }
            }

            if (preserveRunningScript && wasScriptRunning && session != null)
                session.ServerTryStartScript(runningScriptSource, out _);

            LastError = string.Empty;
            LastAutoSaveUtc = DateTime.UtcNow.ToString("O");
            return true;
        }

        public static string GetBackupRootDirectory()
        {
            return Path.Combine(LevelIoPaths.LevelsDirectory, "_Backups");
        }

        public static string GetBackupDirectory(string worldName)
        {
            string sanitized = WorldSaveService.SanitizeWorldName(worldName);
            return Path.Combine(GetBackupRootDirectory(), sanitized);
        }

        public static int CountBackups(string worldName)
        {
            if (string.IsNullOrWhiteSpace(worldName))
                return 0;

            string dir = GetBackupDirectory(worldName);
            if (!Directory.Exists(dir))
                return 0;

            try
            {
                return Directory.GetFiles(dir, "*.zip").Length;
            }
            catch
            {
                return 0;
            }
        }

        public IReadOnlyList<BackupInfo> ListBackups(string worldName)
        {
            if (!WorldSaveService.TryValidateWorldName(worldName, out string sanitized, out _))
                return Array.Empty<BackupInfo>();

            string dir = GetBackupDirectory(sanitized);
            if (!Directory.Exists(dir))
                return Array.Empty<BackupInfo>();

            try
            {
                string[] files = Directory.GetFiles(dir, "*.zip");
                var list = new List<BackupInfo>(files.Length);
                for (int i = 0; i < files.Length; i++)
                {
                    var fi = new FileInfo(files[i]);
                    list.Add(new BackupInfo
                    {
                        fileName = fi.Name,
                        sizeBytes = fi.Length,
                        createdUtc = fi.CreationTimeUtc.ToString("O")
                    });
                }

                list.Sort((a, b) => string.CompareOrdinal(b.fileName, a.fileName));
                return list;
            }
            catch
            {
                return Array.Empty<BackupInfo>();
            }
        }

        public bool CreateBackupZip(string worldName, out string error)
        {
            error = null;
            if (!WorldSaveService.TryValidateWorldName(worldName, out string sanitized, out error))
                return false;

            string worldDir = WorldSaveService.GetUserWorldDirectory(sanitized);
            if (!Directory.Exists(worldDir))
            {
                error = $"World directory not found: {worldDir}";
                return false;
            }

            string backupDir = GetBackupDirectory(sanitized);
            Directory.CreateDirectory(backupDir);

            string baseName = DateTime.Now.ToString("yyyy-MM-dd_HH-mm-ss");
            string zipPath = Path.Combine(backupDir, baseName + ".zip");
            int suffix = 1;
            while (File.Exists(zipPath))
            {
                zipPath = Path.Combine(backupDir, $"{baseName}_{suffix}.zip");
                suffix++;
            }

            string tempPath = zipPath + ".tmp";
            try
            {
                if (File.Exists(tempPath))
                    File.Delete(tempPath);

                ZipFile.CreateFromDirectory(worldDir, tempPath, System.IO.Compression.CompressionLevel.Optimal, includeBaseDirectory: false);
                File.Move(tempPath, zipPath);
                PruneOldBackups(backupDir);
                return true;
            }
            catch (Exception ex)
            {
                try
                {
                    if (File.Exists(tempPath))
                        File.Delete(tempPath);
                }
                catch
                {
                    // Ignore cleanup error.
                }

                error = ex.Message;
                return false;
            }
        }

        void PruneOldBackups(string backupDir)
        {
            int maxKeep = 10;
            if (DedicatedServerRuntime.Instance != null && DedicatedServerRuntime.Instance.ActiveConfig != null)
                maxKeep = Mathf.Max(1, DedicatedServerRuntime.Instance.ActiveConfig.maxBackups);

            try
            {
                string[] files = Directory.GetFiles(backupDir, "*.zip");
                if (files.Length <= maxKeep)
                    return;

                Array.Sort(files, StringComparer.OrdinalIgnoreCase);
                int toDelete = files.Length - maxKeep;
                for (int i = 0; i < toDelete; i++)
                {
                    try
                    {
                        File.Delete(files[i]);
                    }
                    catch
                    {
                        // Ignore individual delete failure.
                    }
                }
            }
            catch
            {
                // Ignore prune failure.
            }
        }

        public bool RestoreBackup(string worldName, string backupFileName, out string error)
        {
            error = null;
            if (!WorldSaveService.TryValidateWorldName(worldName, out string sanitizedWorld, out error))
                return false;

            if (string.IsNullOrWhiteSpace(backupFileName) ||
                backupFileName.IndexOfAny(new[] { '/', '\\' }) >= 0 ||
                backupFileName.Contains("..") ||
                !backupFileName.EndsWith(".zip", StringComparison.OrdinalIgnoreCase))
            {
                error = "Invalid backup file name.";
                return false;
            }

            string backupDir = GetBackupDirectory(sanitizedWorld);
            string zipPath = Path.Combine(backupDir, backupFileName.Trim());
            if (!File.Exists(zipPath))
            {
                error = $"Backup '{backupFileName}' not found.";
                return false;
            }

            bool isActiveWorld = NetworkServer.active &&
                                 WorldSession.HasActiveWorld &&
                                 string.Equals(WorldSession.ActiveWorldName, sanitizedWorld, StringComparison.OrdinalIgnoreCase);

            if (isActiveWorld)
                LevelSessionServer.Instance?.ServerStopScript();

            string stagingDir = Path.Combine(GetBackupRootDirectory(), "_restore_tmp_" + Guid.NewGuid().ToString("N"));
            string worldDir = WorldSaveService.GetUserWorldDirectory(sanitizedWorld);
            string rollbackDir = worldDir + "_rollback_" + Guid.NewGuid().ToString("N");

            try
            {
                Directory.CreateDirectory(stagingDir);
                ZipFile.ExtractToDirectory(zipPath, stagingDir);

                if (!File.Exists(Path.Combine(stagingDir, WorldSaveService.LevelFileName)))
                {
                    error = "Backup archive is missing level.json.";
                    return false;
                }

                if (Directory.Exists(worldDir))
                    Directory.Move(worldDir, rollbackDir);

                Directory.Move(stagingDir, worldDir);

                if (Directory.Exists(rollbackDir))
                    Directory.Delete(rollbackDir, recursive: true);
            }
            catch (Exception ex)
            {
                try
                {
                    if (!Directory.Exists(worldDir) && Directory.Exists(rollbackDir))
                        Directory.Move(rollbackDir, worldDir);
                }
                catch
                {
                    // Best-effort rollback.
                }

                error = $"Failed to restore backup: {ex.Message}";
                return false;
            }
            finally
            {
                try
                {
                    if (Directory.Exists(stagingDir))
                        Directory.Delete(stagingDir, recursive: true);
                }
                catch
                {
                    // Ignore temp cleanup failure.
                }
            }

            if (isActiveWorld && DedicatedServerRuntime.Instance != null)
            {
                if (!DedicatedServerRuntime.Instance.ReloadActiveWorld(out string reloadError))
                {
                    error = $"Backup extracted, but world reload failed: {reloadError}";
                    return false;
                }
            }

            DedicatedServerLogBuffer.LogInfo($"Restored backup '{backupFileName}' for world '{sanitizedWorld}'.");
            return true;
        }

        void RegisterCancelKeyHandler()
        {
            if (cancelKeyRegistered)
                return;

#if !UNITY_EDITOR
            try
            {
                Console.CancelKeyPress += OnConsoleCancelKeyPress;
                cancelKeyRegistered = true;
            }
            catch
            {
                // No console attached.
            }
#endif
        }

        void UnregisterCancelKeyHandler()
        {
            if (!cancelKeyRegistered)
                return;

            try
            {
                Console.CancelKeyPress -= OnConsoleCancelKeyPress;
            }
            catch
            {
                // Ignore.
            }

            cancelKeyRegistered = false;
        }

        void OnConsoleCancelKeyPress(object sender, ConsoleCancelEventArgs e)
        {
            e.Cancel = true;
            DedicatedServerLogBuffer.LogInfo("Ctrl+C received — shutting down server gracefully...");
            DedicatedServerMainThreadDispatcher dispatcher = DedicatedServerMainThreadDispatcher.Instance;
            if (dispatcher != null)
                dispatcher.RunOnMainThread(() => DedicatedServerRuntime.Instance?.ShutdownGracefully());
        }
    }
}
