using System;
using System.IO;
using System.Text;
using System.Threading;
using KaplaoGames.Network;
using KaplaoGames.Server;
using KaplaoGames.Shared;
using Mirror;
using UnityEngine;

namespace KaplaoGames.DedicatedServer
{
    public static class DedicatedServerCommands
    {
#if !UNITY_EDITOR
        static Thread stdinThread;
        static volatile bool stdinStopRequested;
#endif

        public static void StartConsoleInputReader()
        {
#if !UNITY_EDITOR
            if (stdinThread != null)
                return;

            stdinStopRequested = false;
            stdinThread = new Thread(ReadConsoleLoop)
            {
                IsBackground = true,
                Name = "DedicatedServerStdinReader"
            };
            stdinThread.Start();
#endif
        }

        public static void StopConsoleInputReader()
        {
#if !UNITY_EDITOR
            stdinStopRequested = true;
            stdinThread = null;
#endif
        }

#if !UNITY_EDITOR
        static void ReadConsoleLoop()
        {
            try
            {
                while (!stdinStopRequested)
                {
                    string line;
                    try
                    {
                        line = Console.ReadLine();
                    }
                    catch
                    {
                        break;
                    }

                    // EOF (detached console / closed pipe) -> exit loop immediately without spinning.
                    if (line == null)
                        break;

                    if (string.IsNullOrWhiteSpace(line))
                        continue;

                    string commandToRun = line;
                    DedicatedServerMainThreadDispatcher dispatcher = DedicatedServerMainThreadDispatcher.Instance;
                    if (dispatcher != null && !dispatcher.IsShuttingDown)
                    {
                        dispatcher.RunOnMainThread(() =>
                        {
                            string result = Execute(commandToRun);
                            if (!string.IsNullOrWhiteSpace(result))
                                DedicatedServerLogBuffer.LogInfo(result);
                        });
                    }
                }
            }
            catch
            {
                // Ignore stdin termination errors.
            }
        }
#endif

        public static string Execute(string rawCommand)
        {
            if (string.IsNullOrWhiteSpace(rawCommand))
                return "Empty command. Type /help for a list of commands.";

            string trimmed = rawCommand.Trim();
            DedicatedServerLogBuffer.LogCmd($"> {trimmed}");

            string normalized = trimmed.StartsWith("/", StringComparison.Ordinal)
                ? trimmed.Substring(1).Trim()
                : trimmed;

            if (string.IsNullOrEmpty(normalized))
                return GetHelpText();

            int spaceIndex = normalized.IndexOf(' ');
            string cmd = (spaceIndex < 0 ? normalized : normalized.Substring(0, spaceIndex)).ToLowerInvariant();
            string args = spaceIndex < 0 ? string.Empty : normalized.Substring(spaceIndex + 1).Trim();

            switch (cmd)
            {
                case "help":
                case "?":
                    return GetHelpText();

                case "save":
                    return HandleSave();

                case "say":
                    return HandleSay(args);

                case "players":
                    return HandlePlayers();

                case "kick":
                    return HandleKick(args);

                case "ban":
                    return HandleBan(args);

                case "banip":
                    return HandleBanIp(args);

                case "unban":
                    return HandleUnban(args);

                case "unbanip":
                    return HandleUnbanIp(args);

                case "kaplao":
                    return HandleKaplao(args);

                case "mod":
                    return HandleMod(args);

                case "give_coins":
                    return HandleGiveCoins(args);

                case "script":
                    return HandleScript(args);

                case "world":
                    return HandleWorld(args);

                case "stop":
                case "exit":
                case "quit":
                    return HandleStop();

                default:
                    return $"Unknown command '/{cmd}'. Type /help for available commands.";
            }
        }

        static string GetHelpText()
        {
            return
                "Available commands:\n" +
                "  /help              - Show this command list\n" +
                "  /save              - Save world and create backup zip\n" +
                "  /say <text>        - Broadcast [SERVER] announcement to chat\n" +
                "  /players           - List online players with role, IP, ping\n" +
                "  /kick <nick>       - Kick player by nickname\n" +
                "  /ban <nick>        - Ban player by nickname\n" +
                "  /banip <nick>      - Ban player's IP address\n" +
                "  /unban <nick>      - Unban player nickname\n" +
                "  /unbanip <ip>      - Unban IP address\n" +
                "  /kaplao <nick>     - Toggle player role between Runner and Kaplao\n" +
                "  /mod <nick>        - Toggle player moderator status\n" +
                "  /give_coins <nick> <amount> [reason] - Grant KapCoins to a player\n" +
                "  /script start|stop|status - Control level script\n" +
                "  /world <name>      - Save current world and switch to <name>\n" +
                "  /stop              - Save, disconnect clients, and stop server";
        }

        static string HandleSave()
        {
            if (!NetworkServer.active || !WorldSession.HasActiveWorld)
                return "Server is not running an active world.";

            if (DedicatedServerAutoSave.Instance == null)
                return "AutoSave service is not initialized.";

            if (DedicatedServerAutoSave.Instance.SaveNow(createBackup: true, out string error, preserveRunningScript: true))
                return $"World '{WorldSession.ActiveWorldName}' saved and backed up.";

            return $"Save failed: {error}";
        }

        static string HandleSay(string text)
        {
            if (string.IsNullOrWhiteSpace(text))
                return "Usage: /say <text>";

            if (!NetworkServer.active || LevelSessionServer.Instance == null)
                return "Server is not running.";

            LevelSessionServer.Instance.ServerBroadcastSystemMessage(text);
            return $"[SERVER] {text}";
        }

        static string HandlePlayers()
        {
            if (!NetworkServer.active)
                return "Server is not running.";

            var sb = new StringBuilder();
            int count = 0;

            foreach (var kv in NetworkServer.spawned)
            {
                if (kv.Value == null || !kv.Value.TryGetComponent(out NetworkPlayer np))
                    continue;

                count++;
                string ip = np.connectionToClient != null
                    ? LevelSessionServer.NormalizeIp(np.connectionToClient.address)
                    : "local";
                int pingMs = np.connectionToClient != null
                    ? Mathf.RoundToInt((float)(np.connectionToClient.rtt * 1000.0))
                    : 0;

                string flags = string.Empty;
                if (np.isAdmin) flags += " [Admin]";
                if (np.isModerator) flags += " [Mod]";

                sb.AppendLine($"  #{np.netId} {np.displayName} ({np.role}){flags} | IP={ip} | Ping={pingMs}ms");
            }

            if (count == 0)
                return "Online players: 0";

            return $"Online players ({count}):\n{sb.ToString().TrimEnd()}";
        }

        static string HandleKick(string nick)
        {
            if (string.IsNullOrWhiteSpace(nick))
                return "Usage: /kick <nick>";

            if (!NetworkServer.active || LevelSessionServer.Instance == null)
                return "Server is not running.";

            NetworkPlayer target = FindPlayerByNickname(nick);
            if (target == null)
                return $"Player '{nick}' not found.";

            if (target.connectionToClient != null)
                target.connectionToClient.Disconnect();
            else
                LevelSessionServer.Instance.ServerKickByDisplayName(target.displayName);

            return $"Kicked '{target.displayName}'.";
        }

        static string HandleBan(string nick)
        {
            if (string.IsNullOrWhiteSpace(nick))
                return "Usage: /ban <nick>";

            if (!NetworkServer.active || LevelSessionServer.Instance == null)
                return "Server is not running.";

            NetworkPlayer target = FindPlayerByNickname(nick);
            string targetName = target != null ? target.displayName : nick.Trim();
            LevelSessionServer.Instance.ServerSetBanForId(targetName, banned: true);
            if (target != null && target.connectionToClient != null)
                target.connectionToClient.Disconnect();

            return $"Banned '{targetName}'.";
        }

        static string HandleBanIp(string nick)
        {
            if (string.IsNullOrWhiteSpace(nick))
                return "Usage: /banip <nick>";

            if (!NetworkServer.active || LevelSessionServer.Instance == null)
                return "Server is not running.";

            NetworkPlayer target = FindPlayerByNickname(nick);
            if (target == null || target.connectionToClient == null)
                return $"Online player '{nick}' not found.";

            string ip = LevelSessionServer.NormalizeIp(target.connectionToClient.address);
            if (string.IsNullOrEmpty(ip))
                return $"Could not resolve IP for '{target.displayName}'.";

            LevelSessionServer.Instance.ServerSetBanForIp(ip, banned: true);
            target.connectionToClient.Disconnect();
            return $"Banned IP {ip} ({target.displayName}).";
        }

        static string HandleUnban(string nick)
        {
            if (string.IsNullOrWhiteSpace(nick))
                return "Usage: /unban <nick>";

            if (!NetworkServer.active || LevelSessionServer.Instance == null)
                return "Server is not running.";

            LevelSessionServer.Instance.ServerUnbanByDisplayName(nick.Trim());
            return $"Unbanned '{nick.Trim()}'.";
        }

        static string HandleUnbanIp(string ip)
        {
            if (string.IsNullOrWhiteSpace(ip))
                return "Usage: /unbanip <ip>";

            if (!NetworkServer.active || LevelSessionServer.Instance == null)
                return "Server is not running.";

            string normalizedIp = LevelSessionServer.NormalizeIp(ip);
            LevelSessionServer.Instance.ServerUnbanIp(normalizedIp);
            return $"Unbanned IP '{normalizedIp}'.";
        }

        static string HandleKaplao(string nick)
        {
            if (string.IsNullOrWhiteSpace(nick))
                return "Usage: /kaplao <nick>";

            if (!NetworkServer.active || KaplaoNetworkManager.Instance == null)
                return "Server is not running.";

            NetworkPlayer target = FindPlayerByNickname(nick);
            if (target == null)
                return $"Player '{nick}' not found.";

            if (target.role == PlayerRole.Kaplao)
            {
                bool demoted = KaplaoNetworkManager.Instance.TryDemoteKaplaoToRunner(target.netId, actorNetId: target.netId);
                return demoted ? $"Demoted '{target.displayName}' to Runner." : $"Failed to demote '{target.displayName}'.";
            }

            bool promoted = KaplaoNetworkManager.Instance.TryPromoteRunnerToKaplao(target.netId, actorNetId: target.netId, bypassHubLock: true);
            return promoted ? $"Promoted '{target.displayName}' to Kaplao." : $"Failed to promote '{target.displayName}'.";
        }

        static string HandleMod(string nick)
        {
            if (string.IsNullOrWhiteSpace(nick))
                return "Usage: /mod <nick>";

            if (!NetworkServer.active || LevelSessionServer.Instance == null)
                return "Server is not running.";

            NetworkPlayer target = FindPlayerByNickname(nick);
            if (target == null)
                return $"Player '{nick}' not found.";

            bool nextState = !target.isModerator;
            LevelSessionServer.Instance.ServerSetModeratorForId(target.displayName, nextState);
            return $"Moderator status for '{target.displayName}' set to {(nextState ? "ON" : "OFF")}.";
        }

        static string HandleGiveCoins(string rawArgs)
        {
            if (string.IsNullOrWhiteSpace(rawArgs))
                return "Usage: /give_coins <nick> <amount> [reason]";

            string[] parts = rawArgs.Split(new[] { ' ' }, 3, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length < 2)
                return "Usage: /give_coins <nick> <amount> [reason]";

            string nick = parts[0].Trim();
            if (!int.TryParse(parts[1], out int amount) || amount <= 0 || amount > 10000)
                return "Amount must be a whole number between 1 and 10000.";

            string reason = parts.Length >= 3 ? parts[2].Trim() : "Console reward";

            if (DedicatedServerEconomyService.Instance == null)
                return "DedicatedServerEconomyService is not active (requires Dedicated Server mode).";

            NetworkPlayer target = NetworkServer.active ? FindPlayerByNickname(nick) : null;
            DedicatedServerEconomyService.Instance.TryGrantAdminCoins(target, nick, amount, reason, out string status);
            return status;
        }

        static string HandleScript(string sub)
        {
            if (!NetworkServer.active || LevelSessionServer.Instance == null)
                return "Server is not running.";

            string action = (sub ?? string.Empty).Trim().ToLowerInvariant();
            switch (action)
            {
                case "start":
                    string entry = WorldScriptProjectService.GetEntryScriptContent();
                    if (string.IsNullOrWhiteSpace(entry))
                        entry = LevelSessionServer.Instance.LevelScript;
                    if (LevelSessionServer.Instance.ServerTryStartScript(entry, out string err))
                        return "Level script started.";
                    return $"Failed to start script: {err}";

                case "stop":
                    LevelSessionServer.Instance.ServerStopScript();
                    return "Level script stopped.";

                case "status":
                    bool running = LevelSessionServer.Instance.ScriptRunning;
                    int length = LevelSessionServer.Instance.LevelScript?.Length ?? 0;
                    return $"Script running={running}, entryLength={length} chars.";

                default:
                    return "Usage: /script start | /script stop | /script status";
            }
        }

        static string HandleWorld(string worldName)
        {
            if (string.IsNullOrWhiteSpace(worldName))
                return "Usage: /world <name>";

            if (DedicatedServerRuntime.Instance == null)
                return "DedicatedServerRuntime is not initialized.";

            if (DedicatedServerRuntime.Instance.SwitchWorld(worldName, out string error))
                return $"Switching server to world '{worldName.Trim()}'...";

            return $"Failed to switch world: {error}";
        }

        static string HandleStop()
        {
            if (DedicatedServerRuntime.Instance == null)
            {
                Application.Quit();
                return "Stopping application...";
            }

            DedicatedServerRuntime.Instance.ShutdownGracefully();
            return "Server shutting down...";
        }

        public static NetworkPlayer FindPlayerByNickname(string nickname)
        {
            if (string.IsNullOrWhiteSpace(nickname))
                return null;

            string trimmed = nickname.Trim();
            NetworkPlayer caseInsensitiveMatch = null;

            foreach (var kv in NetworkServer.spawned)
            {
                if (kv.Value == null || !kv.Value.TryGetComponent(out NetworkPlayer np))
                    continue;

                if (string.Equals(np.displayName, trimmed, StringComparison.Ordinal))
                    return np;

                if (caseInsensitiveMatch == null &&
                    string.Equals(np.displayName, trimmed, StringComparison.OrdinalIgnoreCase))
                {
                    caseInsensitiveMatch = np;
                }
            }

            return caseInsensitiveMatch;
        }
    }
}
