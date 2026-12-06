using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;

namespace KaplaoGames.DedicatedServer
{
    [Serializable]
    public sealed class DedicatedServerConfig
    {
        public string serverName = "Kaplao Dedicated Server";
        public string worldName = "";
        public bool autoStartServer = true;
        public ushort port = 25565;
        public string transport = "kcp";
        public int maxPlayers = 15;
        public int targetTickRate = 30;
        public bool autoSaveEnabled = true;
        public int autoSaveIntervalMinutes = 5;
        public int maxBackups = 10;
        public bool hubOnlyMode = false;
        public bool allowKaplaoForAdmins = true;
        public bool autoStartWorldScript = false;
        public bool moderateChatDefault = false;
        public bool runnersCanInteractDefault = true;
        public string[] adminNicknames = Array.Empty<string>();
        public string publicAddressHint = "";
        public bool webPanelEnabled = true;
        public string webPanelBindHost = "127.0.0.1";
        public ushort webPanelPort = 8080;
        public string webPanelPassword = "";
        public string gameServerSecret = "";
        public string websiteUrl = "";
        public bool economyRewardsEnabled = true;
        public int playtimeRewardCoins = 10;
        public int playtimeRewardIntervalMinutes = 10;
        public int maxScriptCoinsPerPlayerPerHour = 100;
        public bool tradingEnabled = true;

        [JsonIgnore]
        public bool UseTcpTransport => string.Equals(transport, "tcp", StringComparison.OrdinalIgnoreCase);

        [JsonIgnore]
        public string LoadedFromPath { get; private set; } = string.Empty;

        public static string RuntimeDirectory
        {
            get
            {
#if UNITY_EDITOR
                string dir = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "ServerRuntime"));
#else
                string dir = ResolveBuildRuntimeDirectory();
#endif
                Directory.CreateDirectory(dir);
                return dir;
            }
        }

        public static string DefaultConfigPath => Path.Combine(RuntimeDirectory, "server_config.json");

        static string ResolveBuildRuntimeDirectory()
        {
            try
            {
                if (!string.IsNullOrWhiteSpace(Application.dataPath))
                {
                    DirectoryInfo parent = Directory.GetParent(Application.dataPath);
                    if (parent != null && Directory.Exists(parent.FullName))
                        return parent.FullName;
                }
            }
            catch
            {
                // Fall back to AppDomain base directory below.
            }

            return AppDomain.CurrentDomain.BaseDirectory;
        }

        public static DedicatedServerConfig LoadOrCreate(string customPath = null)
        {
            string resolvedPath = ResolveConfigPathFromArgsOrDefault(customPath);
            DedicatedServerConfig config;

            if (File.Exists(resolvedPath))
            {
                try
                {
                    string json = File.ReadAllText(resolvedPath);
                    config = JsonConvert.DeserializeObject<DedicatedServerConfig>(json) ?? new DedicatedServerConfig();
                }
                catch (Exception ex)
                {
                    Debug.LogError($"[DedicatedServerConfig] Failed to parse '{resolvedPath}': {ex.Message}. Using defaults.");
                    config = new DedicatedServerConfig();
                }
            }
            else
            {
                config = new DedicatedServerConfig();
                config.Sanitize();
                config.LoadedFromPath = resolvedPath;
                config.SaveToFile(out _, resolvedPath);
            }

            config.Sanitize();
            config.LoadedFromPath = resolvedPath;
            config.ApplyCommandLineOverrides();
            config.Sanitize();
            return config;
        }

        static string ResolveConfigPathFromArgsOrDefault(string customPath)
        {
            if (!string.IsNullOrWhiteSpace(customPath))
                return Path.GetFullPath(customPath);

            string[] args = SafeGetCommandLineArgs();
            for (int i = 0; i < args.Length - 1; i++)
            {
                if (string.Equals(args[i], "-config", StringComparison.OrdinalIgnoreCase) &&
                    !string.IsNullOrWhiteSpace(args[i + 1]))
                {
                    return Path.GetFullPath(args[i + 1]);
                }
            }

            return DefaultConfigPath;
        }

        public static bool HasCommandLineFlag(string flagName, string[] argsOverride = null)
        {
            if (string.IsNullOrWhiteSpace(flagName))
                return false;

            string[] args = argsOverride ?? SafeGetCommandLineArgs();
            for (int i = 0; i < args.Length; i++)
            {
                if (string.Equals(args[i], flagName, StringComparison.OrdinalIgnoreCase))
                    return true;
            }

            return false;
        }

        public void ApplyCommandLineOverrides(string[] argsOverride = null)
        {
            string[] args = argsOverride ?? SafeGetCommandLineArgs();
            for (int i = 0; i < args.Length; i++)
            {
                string arg = args[i];
                if (string.IsNullOrWhiteSpace(arg))
                    continue;

                if (string.Equals(arg, "-world", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    worldName = args[++i]?.Trim() ?? string.Empty;
                }
                else if (string.Equals(arg, "-port", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    if (ushort.TryParse(args[++i], NumberStyles.Integer, CultureInfo.InvariantCulture, out ushort parsedPort) && parsedPort > 0)
                        port = parsedPort;
                }
                else if (string.Equals(arg, "-transport", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    string t = args[++i]?.Trim().ToLowerInvariant();
                    if (t == "kcp" || t == "tcp")
                        transport = t;
                }
                else if (string.Equals(arg, "-webport", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    if (ushort.TryParse(args[++i], NumberStyles.Integer, CultureInfo.InvariantCulture, out ushort parsedWebPort) && parsedWebPort > 0)
                        webPanelPort = parsedWebPort;
                }
                else if (string.Equals(arg, "-webhost", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    string h = args[++i]?.Trim();
                    if (!string.IsNullOrWhiteSpace(h))
                        webPanelBindHost = h;
                }
                else if (string.Equals(arg, "-tickrate", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    if (int.TryParse(args[++i], NumberStyles.Integer, CultureInfo.InvariantCulture, out int parsedTick))
                        targetTickRate = parsedTick;
                }
                else if (string.Equals(arg, "-maxplayers", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    if (int.TryParse(args[++i], NumberStyles.Integer, CultureInfo.InvariantCulture, out int parsedMax))
                        maxPlayers = parsedMax;
                }
                else if (string.Equals(arg, "-hubonly", StringComparison.OrdinalIgnoreCase))
                {
                    if (i + 1 < args.Length &&
                        !args[i + 1].StartsWith("-", StringComparison.Ordinal) &&
                        bool.TryParse(args[i + 1], out bool parsedHub))
                    {
                        hubOnlyMode = parsedHub;
                        i++;
                    }
                    else
                    {
                        hubOnlyMode = true;
                    }
                }
            }
        }

        public void Sanitize()
        {
            serverName = string.IsNullOrWhiteSpace(serverName) ? "Kaplao Dedicated Server" : serverName.Trim();
            worldName = string.IsNullOrWhiteSpace(worldName) ? string.Empty : worldName.Trim();
            if (port == 0)
                port = 25565;

            transport = string.Equals(transport?.Trim(), "tcp", StringComparison.OrdinalIgnoreCase)
                ? "tcp"
                : "kcp";

            maxPlayers = Mathf.Clamp(maxPlayers, 1, 100);
            targetTickRate = Mathf.Clamp(targetTickRate, 10, 120);
            autoSaveIntervalMinutes = Mathf.Clamp(autoSaveIntervalMinutes, 1, 1440);
            maxBackups = Mathf.Clamp(maxBackups, 1, 200);
            publicAddressHint = string.IsNullOrWhiteSpace(publicAddressHint) ? string.Empty : publicAddressHint.Trim();
            webPanelBindHost = string.IsNullOrWhiteSpace(webPanelBindHost) ? "127.0.0.1" : webPanelBindHost.Trim();
            if (webPanelPort == 0)
                webPanelPort = 8080;
            webPanelPassword ??= string.Empty;
            gameServerSecret ??= string.Empty;
            websiteUrl = string.IsNullOrWhiteSpace(websiteUrl) ? string.Empty : websiteUrl.Trim().TrimEnd('/');
            playtimeRewardCoins = Mathf.Clamp(playtimeRewardCoins, 0, 500);
            playtimeRewardIntervalMinutes = Mathf.Clamp(playtimeRewardIntervalMinutes, 1, 1440);
            maxScriptCoinsPerPlayerPerHour = Mathf.Clamp(maxScriptCoinsPerPlayerPerHour, 0, 10000);

            if (adminNicknames == null)
            {
                adminNicknames = Array.Empty<string>();
            }
            else
            {
                var cleaned = new List<string>(adminNicknames.Length);
                var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                for (int i = 0; i < adminNicknames.Length; i++)
                {
                    string nick = adminNicknames[i]?.Trim();
                    if (!string.IsNullOrEmpty(nick) && seen.Add(nick))
                        cleaned.Add(nick);
                }

                adminNicknames = cleaned.ToArray();
            }
        }

        public bool IsAdminNickname(string nickname)
        {
            if (string.IsNullOrWhiteSpace(nickname) || adminNicknames == null || adminNicknames.Length == 0)
                return false;

            string trimmed = nickname.Trim();
            for (int i = 0; i < adminNicknames.Length; i++)
            {
                if (string.Equals(adminNicknames[i], trimmed, StringComparison.OrdinalIgnoreCase))
                    return true;
            }

            return false;
        }

        public bool SaveToFile(out string error, string path = null)
        {
            error = null;
            Sanitize();
            string targetPath = !string.IsNullOrWhiteSpace(path)
                ? Path.GetFullPath(path)
                : (!string.IsNullOrWhiteSpace(LoadedFromPath) ? LoadedFromPath : DefaultConfigPath);

            try
            {
                string directory = Path.GetDirectoryName(targetPath);
                if (!string.IsNullOrEmpty(directory))
                    Directory.CreateDirectory(directory);

                string json = JsonConvert.SerializeObject(this, Formatting.Indented);
                File.WriteAllText(targetPath, json);
                LoadedFromPath = targetPath;
                return true;
            }
            catch (Exception ex)
            {
                error = ex.Message;
                return false;
            }
        }

        public DedicatedServerConfig Clone()
        {
            var copy = (DedicatedServerConfig)MemberwiseClone();
            copy.adminNicknames = adminNicknames != null ? (string[])adminNicknames.Clone() : Array.Empty<string>();
            return copy;
        }

        static string[] SafeGetCommandLineArgs()
        {
            try
            {
                return Environment.GetCommandLineArgs() ?? Array.Empty<string>();
            }
            catch
            {
                return Array.Empty<string>();
            }
        }
    }
}
