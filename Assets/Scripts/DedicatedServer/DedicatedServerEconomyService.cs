using System;
using System.Collections;
using System.Collections.Generic;
using System.Text;
using KaplaoGames.Network;
using KaplaoGames.Shared;
using Mirror;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Networking;

namespace KaplaoGames.DedicatedServer
{
    /// <summary>
    /// Dedicated-server service for KapCoins rewards:
    /// - Periodic online playtime payouts
    /// - Hourly rate-limited .ks script giveCoins() payouts
    /// - Console (/give_coins) & Web Panel (+KC) payouts
    /// </summary>
    [DisallowMultipleComponent]
    public sealed class DedicatedServerEconomyService : MonoBehaviour
    {
        public static DedicatedServerEconomyService Instance { get; private set; }

        readonly Dictionary<string, float> playtimeAccumulators = new Dictionary<string, float>(StringComparer.OrdinalIgnoreCase);
        readonly Dictionary<string, List<ScriptGrantRecord>> scriptGrantHistory = new Dictionary<string, List<ScriptGrantRecord>>(StringComparer.OrdinalIgnoreCase);
        readonly HashSet<string> creditedEmailsThisFrame = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        struct ScriptGrantRecord
        {
            public DateTime TimestampUtc;
            public int Amount;
        }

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

        void Update()
        {
            if (!NetworkServer.active)
            {
                if (playtimeAccumulators.Count > 0)
                    playtimeAccumulators.Clear();
                return;
            }

            if (!DedicatedServerRuntime.IsDedicatedServerActive)
                return;

            DedicatedServerConfig cfg = ActiveConfig;
            if (cfg == null || !cfg.economyRewardsEnabled || cfg.playtimeRewardCoins <= 0)
                return;

            if (string.IsNullOrWhiteSpace(ResolveGameServerSecret()))
                return;

            float intervalSeconds = Mathf.Max(1, cfg.playtimeRewardIntervalMinutes) * 60f;
            float dt = Time.unscaledDeltaTime;
            if (dt <= 0f)
                return;

            creditedEmailsThisFrame.Clear();

            foreach (var kv in NetworkServer.spawned)
            {
                if (kv.Value == null || !kv.Value.TryGetComponent(out NetworkPlayer np))
                    continue;

                if (string.IsNullOrWhiteSpace(np.accountEmail))
                    continue;

                string key = np.accountEmail.Trim().ToLowerInvariant();
                if (!creditedEmailsThisFrame.Add(key))
                    continue;

                playtimeAccumulators.TryGetValue(key, out float elapsed);
                elapsed += dt;

                if (elapsed >= intervalSeconds)
                {
                    elapsed -= intervalSeconds;
                    playtimeAccumulators[key] = elapsed;

                    int coins = Mathf.Clamp(cfg.playtimeRewardCoins, 1, 500);
                    string reason = $"Playtime ({cfg.playtimeRewardIntervalMinutes}m online)";
                    StartCoroutine(SendRewardCoroutine(
                        np,
                        key,
                        np.displayName,
                        coins,
                        "playtime",
                        reason,
                        onFailed: null));
                }
                else
                {
                    playtimeAccumulators[key] = elapsed;
                }
            }
        }

        DedicatedServerConfig ActiveConfig =>
            DedicatedServerRuntime.Instance != null ? DedicatedServerRuntime.Instance.ActiveConfig : null;

        public string ResolveWebsiteUrl()
        {
            DedicatedServerConfig cfg = ActiveConfig;
            if (cfg != null && !string.IsNullOrWhiteSpace(cfg.websiteUrl))
                return PublicLevelCatalogConfig.NormalizeWebsiteUrl(cfg.websiteUrl);

            return KaplaoEconomyService.ResolveWebsiteUrl();
        }

        public string ResolveGameServerSecret()
        {
            DedicatedServerConfig cfg = ActiveConfig;
            if (cfg != null && !string.IsNullOrWhiteSpace(cfg.gameServerSecret))
                return cfg.gameServerSecret.Trim();

            PublicLevelCatalogConfig catalog = PublicLevelCatalogConfig.Load();
            if (catalog != null && !string.IsNullOrWhiteSpace(catalog.GameServerSecret))
                return catalog.GameServerSecret;

            if (KaplaoAccountConfig.Instance != null && !string.IsNullOrWhiteSpace(KaplaoAccountConfig.Instance.GameServerSecret))
                return KaplaoAccountConfig.Instance.GameServerSecret;

            return string.Empty;
        }

        public bool TryGrantScriptCoins(NetworkPlayer target, int amount, string reason, out string message)
        {
            message = null;
            if (!DedicatedServerRuntime.IsDedicatedServerActive ||
                KaplaoNetworkManager.Instance == null ||
                !KaplaoNetworkManager.Instance.IsDedicatedServerMode)
            {
                message = "giveCoins() only works on a Kaplao Dedicated Server.";
                return false;
            }

            DedicatedServerConfig cfg = ActiveConfig;
            if (cfg == null || !cfg.economyRewardsEnabled)
            {
                message = "Economy rewards are disabled in server_config.json.";
                return false;
            }

            if (string.IsNullOrWhiteSpace(ResolveGameServerSecret()))
            {
                message = "GameServerSecret is not configured on the server.";
                return false;
            }

            if (target == null)
            {
                message = "Target player is null.";
                return false;
            }

            if (string.IsNullOrWhiteSpace(target.accountEmail))
            {
                message = $"Player '{target.displayName}' is not signed into a verified Kaplao account.";
                return false;
            }

            if (amount <= 0)
            {
                message = "Coin amount must be positive.";
                return false;
            }

            if (amount > 500)
            {
                message = $"Script coin reward ({amount}) exceeds single-grant limit (500 KC).";
                return false;
            }

            string emailKey = target.accountEmail.Trim().ToLowerInvariant();
            int hourlyCap = Mathf.Max(0, cfg.maxScriptCoinsPerPlayerPerHour);
            DateTime nowUtc = DateTime.UtcNow;

            if (!scriptGrantHistory.TryGetValue(emailKey, out List<ScriptGrantRecord> history))
            {
                history = new List<ScriptGrantRecord>();
                scriptGrantHistory[emailKey] = history;
            }

            DateTime cutoff = nowUtc.AddHours(-1);
            int usedThisHour = 0;
            for (int i = history.Count - 1; i >= 0; i--)
            {
                if (history[i].TimestampUtc < cutoff)
                    history.RemoveAt(i);
                else
                    usedThisHour += history[i].Amount;
            }

            if (usedThisHour + amount > hourlyCap)
            {
                message =
                    $"Hourly script coin limit reached for '{target.displayName}' ({usedThisHour}/{hourlyCap} KC in the last hour).";
                DedicatedServerLogBuffer.LogWarn($"[Economy] {message}");
                return false;
            }

            var grantRecord = new ScriptGrantRecord { TimestampUtc = nowUtc, Amount = amount };
            history.Add(grantRecord);

            string cleanReason = string.IsNullOrWhiteSpace(reason) ? "Level script reward" : reason.Trim();
            StartCoroutine(SendRewardCoroutine(
                target,
                emailKey,
                target.displayName,
                amount,
                "script_reward",
                cleanReason,
                onFailed: () =>
                {
                    history.Remove(grantRecord);
                }));

            message = $"Granting {amount} KC to '{target.displayName}' ({cleanReason}).";
            return true;
        }

        public bool TryGrantAdminCoins(
            NetworkPlayer onlineTarget,
            string fallbackNickname,
            int amount,
            string reason,
            out string statusMessage)
        {
            if (amount <= 0 || amount > 10000)
            {
                statusMessage = "Amount must be between 1 and 10000 KC.";
                return false;
            }

            if (string.IsNullOrWhiteSpace(ResolveGameServerSecret()))
            {
                statusMessage = "GameServerSecret is not configured (set in PublicLevelCatalogConfig or server_config.json).";
                return false;
            }

            string email = onlineTarget != null && !string.IsNullOrWhiteSpace(onlineTarget.accountEmail)
                ? onlineTarget.accountEmail.Trim().ToLowerInvariant()
                : string.Empty;
            string nick = onlineTarget != null
                ? onlineTarget.displayName
                : (fallbackNickname ?? string.Empty).Trim();

            if (string.IsNullOrWhiteSpace(email) && string.IsNullOrWhiteSpace(nick))
            {
                statusMessage = "Player nickname or verified email is required.";
                return false;
            }

            string cleanReason = string.IsNullOrWhiteSpace(reason) ? "Server admin reward" : reason.Trim();
            StartCoroutine(SendRewardCoroutine(
                onlineTarget,
                email,
                nick,
                amount,
                "admin_grant",
                cleanReason,
                onFailed: null));

            statusMessage = $"Sending +{amount} KC to '{nick}' ({cleanReason})...";
            return true;
        }

        IEnumerator SendRewardCoroutine(
            NetworkPlayer targetPlayer,
            string email,
            string nickname,
            int amount,
            string txType,
            string reason,
            Action onFailed)
        {
            string secret = ResolveGameServerSecret();
            if (string.IsNullOrWhiteSpace(secret))
            {
                DedicatedServerLogBuffer.LogWarn("[Economy] Cannot grant coins: GameServerSecret is empty.");
                onFailed?.Invoke();
                yield break;
            }

            string url = ResolveWebsiteUrl() + "/api/game/economy/reward";
            var payload = new Dictionary<string, object>
            {
                ["amount"] = amount,
                ["txType"] = txType,
                ["description"] = reason ?? string.Empty
            };
            if (!string.IsNullOrWhiteSpace(email))
                payload["email"] = email;
            if (!string.IsNullOrWhiteSpace(nickname))
                payload["nickname"] = nickname;

            string json = JsonConvert.SerializeObject(payload);
            byte[] bodyBytes = Encoding.UTF8.GetBytes(json);

            using (UnityWebRequest req = new UnityWebRequest(url, UnityWebRequest.kHttpVerbPOST))
            {
                req.uploadHandler = new UploadHandlerRaw(bodyBytes);
                req.downloadHandler = new DownloadHandlerBuffer();
                req.SetRequestHeader("Content-Type", "application/json");
                req.SetRequestHeader("X-Kaplao-Game-Secret", secret);
                req.timeout = 12;

                yield return req.SendWebRequest();

                string responseText = req.downloadHandler != null ? req.downloadHandler.text : string.Empty;
                if (req.result != UnityWebRequest.Result.Success)
                {
                    string err = TryExtractError(responseText, req.error, req.responseCode);
                    DedicatedServerLogBuffer.LogWarn(
                        $"[Economy] Failed to grant +{amount} KC ({txType}) to '{nickname}': {err}");
                    onFailed?.Invoke();
                    yield break;
                }

                try
                {
                    JObject obj = JObject.Parse(responseText);
                    bool ok = obj["ok"]?.Value<bool>() ?? false;
                    if (!ok)
                    {
                        string err = obj["error"]?.Value<string>() ?? "Unknown server error";
                        DedicatedServerLogBuffer.LogWarn(
                            $"[Economy] Reward rejected for '{nickname}': {err}");
                        onFailed?.Invoke();
                        yield break;
                    }

                    long newBalance = obj["newBalance"]?.Value<long>() ?? 0L;
                    string resolvedNick = obj["nickname"]?.Value<string>() ?? nickname;
                    DedicatedServerLogBuffer.LogInfo(
                        $"[Economy] +{amount} KC ({txType}) -> {resolvedNick} (new balance: {newBalance} KC) [{reason}]");

                    if (NetworkServer.active &&
                        targetPlayer != null &&
                        targetPlayer.connectionToClient != null &&
                        targetPlayer.connectionToClient.isReady)
                    {
                        targetPlayer.TargetNotifyCoinsReceived(
                            targetPlayer.connectionToClient,
                            amount,
                            newBalance,
                            reason);
                    }
                }
                catch (Exception ex)
                {
                    DedicatedServerLogBuffer.LogWarn($"[Economy] Invalid reward response JSON: {ex.Message}");
                    onFailed?.Invoke();
                }
            }
        }

        static string TryExtractError(string body, string fallback, long code)
        {
            if (!string.IsNullOrWhiteSpace(body))
            {
                try
                {
                    JObject obj = JObject.Parse(body);
                    string err = obj["error"]?.Value<string>();
                    if (!string.IsNullOrWhiteSpace(err))
                        return err;
                }
                catch
                {
                    // Not JSON
                }
            }

            return !string.IsNullOrWhiteSpace(fallback) ? $"{fallback} ({code})" : $"HTTP {code}";
        }
    }
}
