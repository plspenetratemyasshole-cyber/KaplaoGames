using System;
using System.Collections;
using System.Collections.Generic;
using System.Text;
using KaplaoGames.Client;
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
    /// Server-authoritative P2P Trade State Machine on Kaplao Dedicated Server.
    /// Never trusts client item lists; fetches snapshots via X-Kaplao-Game-Secret
    /// and executes trades atomically via /api/game/economy/trade-execute.
    /// </summary>
    [DisallowMultipleComponent]
    public sealed class DedicatedServerTradeManager : MonoBehaviour
    {
        public const int MaxItemsPerSide = 8;
        public const float InviteTimeoutSeconds = 30f;
        public const float AntiScamLockDelaySeconds = 2.0f;
        const int DirectTradeOpenMaxChars = 12000;
        const int TradeOpenChunkChars = 4000;

        public static DedicatedServerTradeManager Instance { get; private set; }

        enum TradePhase
        {
            LoadingInventories,
            Negotiating,
            Executing
        }

        sealed class PendingInvite
        {
            public string TradeId;
            public NetworkConnectionToClient RequesterConn;
            public NetworkConnectionToClient TargetConn;
            public string RequesterNick;
            public string TargetNick;
            public string RequesterEmail;
            public string TargetEmail;
            public float ExpiresAtUnscaled;
        }

        sealed class TradeSide
        {
            public NetworkConnectionToClient Conn;
            public string Email;
            public string Nickname;
            public long SnapshotBalance;
            public List<KaplaoTradeItemSnapshot> SnapshotItems = new List<KaplaoTradeItemSnapshot>();
            public Dictionary<string, KaplaoTradeItemSnapshot> SnapshotById = new Dictionary<string, KaplaoTradeItemSnapshot>(StringComparer.OrdinalIgnoreCase);
            public List<string> OfferedItemIds = new List<string>();
            public long OfferedCoins;
            public bool Locked;
            public bool Confirmed;
            public bool InventoryLoaded;
            public string InventoryError;
        }

        sealed class TradeSession
        {
            public string TradeId;
            public TradePhase Phase;
            public TradeSide SideA;
            public TradeSide SideB;
            public float ConfirmUnlockUnscaledTime;
        }

        readonly Dictionary<string, PendingInvite> pendingInvites = new Dictionary<string, PendingInvite>(StringComparer.Ordinal);
        readonly Dictionary<string, TradeSession> activeSessions = new Dictionary<string, TradeSession>(StringComparer.Ordinal);
        readonly List<string> expiredBuffer = new List<string>();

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
                if (pendingInvites.Count > 0) pendingInvites.Clear();
                if (activeSessions.Count > 0) activeSessions.Clear();
                return;
            }

            if (pendingInvites.Count == 0)
                return;

            float now = Time.unscaledTime;
            expiredBuffer.Clear();
            foreach (var kv in pendingInvites)
            {
                PendingInvite inv = kv.Value;
                if (inv == null ||
                    now > inv.ExpiresAtUnscaled ||
                    !IsConnConnected(inv.RequesterConn) ||
                    !IsConnConnected(inv.TargetConn))
                {
                    expiredBuffer.Add(kv.Key);
                }
            }

            for (int i = 0; i < expiredBuffer.Count; i++)
            {
                string id = expiredBuffer[i];
                if (!pendingInvites.TryGetValue(id, out PendingInvite inv))
                    continue;
                pendingInvites.Remove(id);

                if (inv == null)
                    continue;

                SendFeedback(inv.RequesterConn, true, $"Запрос на трейд игроку {inv.TargetNick} истёк.");
                if (IsConnConnected(inv.TargetConn))
                    ResolvePlayer(inv.TargetConn)?.TargetTradeClosed(inv.TargetConn, string.Empty);
            }
        }

        [Server]
        public static void ServerHandleTradeChatCommand(NetworkPlayer requester, string targetNickname)
        {
            if (requester == null || requester.connectionToClient == null)
                return;

            if (Instance == null)
            {
                requester.TargetTradeFeedback(
                    requester.connectionToClient,
                    true,
                    "Трейды доступны только на выделенном сервере Kaplao");
                return;
            }

            Instance.ServerRequestTradeByNickname(requester, targetNickname);
        }

        [Server]
        public void ServerRequestTradeByNickname(NetworkPlayer requester, string targetNickname)
        {
            if (!ValidateServerEnvironment(requester))
                return;

            if (string.IsNullOrWhiteSpace(targetNickname))
            {
                SendFeedback(requester.connectionToClient, true, "Использование: /trade <ник игрока>");
                return;
            }

            string cleanNick = targetNickname.Trim();
            NetworkPlayer found = null;
            foreach (var kv in NetworkServer.spawned)
            {
                if (kv.Value != null &&
                    kv.Value.TryGetComponent(out NetworkPlayer np) &&
                    np != null &&
                    string.Equals(np.displayName, cleanNick, StringComparison.OrdinalIgnoreCase))
                {
                    found = np;
                    break;
                }
            }

            if (found == null)
            {
                SendFeedback(requester.connectionToClient, true, $"Игрок «{cleanNick}» не найден в сети.");
                return;
            }

            ServerRequestTrade(requester, found.netId);
        }

        [Server]
        public void ServerRequestTrade(NetworkPlayer requester, uint targetNetId)
        {
            if (!ValidateServerEnvironment(requester))
                return;

            if (!NetworkServer.spawned.TryGetValue(targetNetId, out NetworkIdentity targetIdentity) ||
                targetIdentity == null ||
                !targetIdentity.TryGetComponent(out NetworkPlayer target) ||
                target == null ||
                target.connectionToClient == null)
            {
                SendFeedback(requester.connectionToClient, true, "Целевой игрок не найден.");
                return;
            }

            if (target.netId == requester.netId || target.connectionToClient == requester.connectionToClient)
            {
                SendFeedback(requester.connectionToClient, true, "Нельзя торговать с самим собой.");
                return;
            }

            if (!ValidatePlayersEligible(requester, target, out string err))
            {
                SendFeedback(requester.connectionToClient, true, err);
                return;
            }

            if (IsConnectionBusy(requester.connectionToClient) || IsAccountBusy(requester.accountEmail))
            {
                SendFeedback(requester.connectionToClient, true, "У вас уже есть активный обмен или запрос.");
                return;
            }

            if (IsConnectionBusy(target.connectionToClient) || IsAccountBusy(target.accountEmail))
            {
                SendFeedback(requester.connectionToClient, true, $"Игрок {target.displayName} сейчас занят другим обменом.");
                return;
            }

            string tradeId = Guid.NewGuid().ToString("N");
            var invite = new PendingInvite
            {
                TradeId = tradeId,
                RequesterConn = requester.connectionToClient,
                TargetConn = target.connectionToClient,
                RequesterNick = requester.displayName,
                TargetNick = target.displayName,
                RequesterEmail = requester.accountEmail.Trim().ToLowerInvariant(),
                TargetEmail = target.accountEmail.Trim().ToLowerInvariant(),
                ExpiresAtUnscaled = Time.unscaledTime + InviteTimeoutSeconds
            };
            pendingInvites[tradeId] = invite;

            target.TargetTradeInviteReceived(target.connectionToClient, tradeId, requester.displayName, InviteTimeoutSeconds);
            SendFeedback(requester.connectionToClient, false, $"Запрос на трейд отправлен игроку {target.displayName}...");
        }

        [Server]
        public void ServerRespondTradeInvite(NetworkPlayer responder, string tradeId, bool accept)
        {
            if (responder == null || responder.connectionToClient == null || string.IsNullOrWhiteSpace(tradeId))
                return;

            if (!pendingInvites.TryGetValue(tradeId, out PendingInvite invite))
            {
                SendFeedback(responder.connectionToClient, true, "Приглашение на обмен устарело или отменено.");
                return;
            }

            if (invite.TargetConn != responder.connectionToClient)
                return;

            pendingInvites.Remove(tradeId);

            if (!accept)
            {
                SendFeedback(invite.RequesterConn, true, $"Игрок {responder.displayName} отклонил запрос на обмен.");
                return;
            }

            if (Time.unscaledTime > invite.ExpiresAtUnscaled)
            {
                SendFeedback(responder.connectionToClient, true, "Срок приглашения истёк.");
                SendFeedback(invite.RequesterConn, true, $"Запрос на трейд игроку {responder.displayName} истёк.");
                return;
            }

            NetworkPlayer requester = ResolvePlayer(invite.RequesterConn);
            if (!ValidateServerEnvironment(responder))
                return;

            if (!ValidatePlayersEligible(requester, responder, out string err))
            {
                SendFeedback(responder.connectionToClient, true, err ?? "Обмен невозможен.");
                if (requester != null)
                    SendFeedback(invite.RequesterConn, true, err ?? "Обмен невозможен.");
                return;
            }

            if (IsConnectionBusy(invite.RequesterConn) ||
                IsConnectionBusy(invite.TargetConn) ||
                IsAccountBusy(requester.accountEmail) ||
                IsAccountBusy(responder.accountEmail))
            {
                SendFeedback(responder.connectionToClient, true, "Один из игроков уже участвует в обмене.");
                SendFeedback(invite.RequesterConn, true, "Один из игроков уже участвует в обмене.");
                return;
            }

            var session = new TradeSession
            {
                TradeId = tradeId,
                Phase = TradePhase.LoadingInventories,
                SideA = new TradeSide
                {
                    Conn = invite.RequesterConn,
                    Email = requester.accountEmail.Trim().ToLowerInvariant(),
                    Nickname = requester.displayName
                },
                SideB = new TradeSide
                {
                    Conn = invite.TargetConn,
                    Email = responder.accountEmail.Trim().ToLowerInvariant(),
                    Nickname = responder.displayName
                }
            };
            activeSessions[tradeId] = session;

            SendFeedback(session.SideA.Conn, false, $"Открытие обмена с {session.SideB.Nickname}...");
            SendFeedback(session.SideB.Conn, false, $"Открытие обмена с {session.SideA.Nickname}...");
            StartCoroutine(LoadInventoriesAndOpenCoroutine(session));
        }

        [Server]
        public void ServerToggleOfferItem(NetworkPlayer player, string tradeId, string inventoryItemId)
        {
            if (!TryGetNegotiatingSession(player, tradeId, out TradeSession session, out TradeSide side, out _))
                return;

            if (string.IsNullOrWhiteSpace(inventoryItemId))
                return;

            string cleanId = inventoryItemId.Trim();
            if (!side.SnapshotById.ContainsKey(cleanId))
            {
                SendFeedback(side.Conn, true, "Предмет недоступен для обмена.");
                return;
            }

            int idx = side.OfferedItemIds.FindIndex(x => string.Equals(x, cleanId, StringComparison.OrdinalIgnoreCase));
            if (idx >= 0)
            {
                side.OfferedItemIds.RemoveAt(idx);
            }
            else
            {
                if (side.OfferedItemIds.Count >= MaxItemsPerSide)
                {
                    SendFeedback(side.Conn, true, $"Максимум {MaxItemsPerSide} предметов с одной стороны.");
                    return;
                }
                side.OfferedItemIds.Add(cleanId);
            }

            ResetAntiScamLocks(session);
            BroadcastTradeState(session);
        }

        [Server]
        public void ServerSetOfferCoins(NetworkPlayer player, string tradeId, long coins)
        {
            if (!TryGetNegotiatingSession(player, tradeId, out TradeSession session, out TradeSide side, out _))
                return;

            long clamped = Math.Max(0L, Math.Min(coins, side.SnapshotBalance));
            if (coins < 0)
            {
                SendFeedback(side.Conn, true, "Сумма KC не может быть отрицательной.");
                return;
            }
            if (coins > side.SnapshotBalance)
            {
                SendFeedback(side.Conn, true, $"Максимум доступно: {KaplaoEconomyService.FormatKc(side.SnapshotBalance)}");
            }

            if (side.OfferedCoins == clamped)
                return;

            side.OfferedCoins = clamped;
            ResetAntiScamLocks(session);
            BroadcastTradeState(session);
        }

        [Server]
        public void ServerSetTradeLock(NetworkPlayer player, string tradeId, bool locked)
        {
            if (!TryGetNegotiatingSession(player, tradeId, out TradeSession session, out TradeSide side, out _))
                return;

            if (side.Locked == locked)
                return;

            side.Locked = locked;
            if (!locked)
            {
                session.SideA.Confirmed = false;
                session.SideB.Confirmed = false;
                session.ConfirmUnlockUnscaledTime = 0f;
            }
            else if (session.SideA.Locked && session.SideB.Locked)
            {
                session.SideA.Confirmed = false;
                session.SideB.Confirmed = false;
                session.ConfirmUnlockUnscaledTime = Time.unscaledTime + AntiScamLockDelaySeconds;
            }

            BroadcastTradeState(session);
        }

        [Server]
        public void ServerConfirmTrade(NetworkPlayer player, string tradeId)
        {
            if (!TryGetNegotiatingSession(player, tradeId, out TradeSession session, out TradeSide side, out _))
                return;

            if (!session.SideA.Locked || !session.SideB.Locked)
            {
                SendFeedback(side.Conn, true, "Оба игрока должны сначала зафиксировать предложение.");
                return;
            }

            if (Time.unscaledTime < session.ConfirmUnlockUnscaledTime)
            {
                SendFeedback(side.Conn, true, "Подождите окончания 2-секундной проверки.");
                BroadcastTradeState(session);
                return;
            }

            int totalOffered = session.SideA.OfferedItemIds.Count + session.SideB.OfferedItemIds.Count;
            if (totalOffered == 0 && session.SideA.OfferedCoins == 0 && session.SideB.OfferedCoins == 0)
            {
                SendFeedback(side.Conn, true, "Добавьте хотя бы 1 предмет или KC.");
                return;
            }

            side.Confirmed = true;
            if (session.SideA.Confirmed && session.SideB.Confirmed)
            {
                session.Phase = TradePhase.Executing;
                BroadcastTradeState(session);
                StartCoroutine(ExecuteTradeCoroutine(session));
                return;
            }

            BroadcastTradeState(session);
        }

        [Server]
        public void ServerCancelTrade(NetworkPlayer player, string tradeId)
        {
            if (player == null || player.connectionToClient == null || string.IsNullOrWhiteSpace(tradeId))
                return;

            if (pendingInvites.TryGetValue(tradeId, out PendingInvite invite) &&
                (invite.RequesterConn == player.connectionToClient || invite.TargetConn == player.connectionToClient))
            {
                pendingInvites.Remove(tradeId);
                SendFeedback(invite.RequesterConn, true, "Приглашение на обмен отменено.");
                if (IsConnConnected(invite.TargetConn))
                    ResolvePlayer(invite.TargetConn)?.TargetTradeClosed(invite.TargetConn, "Приглашение отменено.");
                return;
            }

            if (!activeSessions.TryGetValue(tradeId, out TradeSession session))
                return;

            if (session.SideA.Conn != player.connectionToClient && session.SideB.Conn != player.connectionToClient)
                return;

            if (session.Phase == TradePhase.Executing)
            {
                SendFeedback(player.connectionToClient, true, "Обмен уже выполняется, подождите...");
                return;
            }

            CloseSession(session, $"Обмен отменён игроком {player.displayName}.");
        }

        [Server]
        public void ServerHandleDisconnect(NetworkConnectionToClient conn)
        {
            if (conn == null)
                return;

            var toRemoveInvites = new List<string>();
            foreach (var kv in pendingInvites)
            {
                PendingInvite inv = kv.Value;
                if (inv != null && (inv.RequesterConn == conn || inv.TargetConn == conn))
                    toRemoveInvites.Add(kv.Key);
            }
            for (int i = 0; i < toRemoveInvites.Count; i++)
            {
                string id = toRemoveInvites[i];
                PendingInvite inv = pendingInvites[id];
                pendingInvites.Remove(id);
                if (inv.RequesterConn != conn && IsConnConnected(inv.RequesterConn))
                    SendFeedback(inv.RequesterConn, true, $"Игрок {inv.TargetNick} отключился.");
                if (inv.TargetConn != conn && IsConnConnected(inv.TargetConn))
                    ResolvePlayer(inv.TargetConn)?.TargetTradeClosed(inv.TargetConn, string.Empty);
            }

            var toCloseSessions = new List<TradeSession>();
            foreach (var kv in activeSessions)
            {
                TradeSession s = kv.Value;
                if (s != null && (s.SideA.Conn == conn || s.SideB.Conn == conn))
                    toCloseSessions.Add(s);
            }
            for (int i = 0; i < toCloseSessions.Count; i++)
            {
                TradeSession s = toCloseSessions[i];
                if (s.Phase == TradePhase.Executing)
                    continue;
                string leaver = s.SideA.Conn == conn ? s.SideA.Nickname : s.SideB.Nickname;
                CloseSession(s, $"Игрок {leaver} вышел с сервера.");
            }
        }

        bool ValidateServerEnvironment(NetworkPlayer requester)
        {
            if (requester == null || requester.connectionToClient == null)
                return false;

            if (!NetworkServer.active ||
                KaplaoNetworkManager.Instance == null ||
                !KaplaoNetworkManager.Instance.IsDedicatedServerMode)
            {
                SendFeedback(requester.connectionToClient, true, "Трейды доступны только на выделенном сервере Kaplao");
                return false;
            }

            DedicatedServerConfig cfg = DedicatedServerRuntime.Instance != null
                ? DedicatedServerRuntime.Instance.ActiveConfig
                : null;
            if (cfg == null || !cfg.tradingEnabled)
            {
                SendFeedback(requester.connectionToClient, true, "Трейды отключены настройками сервера.");
                return false;
            }

            if (DedicatedServerEconomyService.Instance == null ||
                string.IsNullOrWhiteSpace(DedicatedServerEconomyService.Instance.ResolveGameServerSecret()))
            {
                SendFeedback(requester.connectionToClient, true, "Сервер не настроен для трейдов (нет GameServerSecret).");
                return false;
            }

            return true;
        }

        static bool ValidatePlayersEligible(NetworkPlayer a, NetworkPlayer b, out string error)
        {
            error = null;
            if (a == null || b == null || !IsConnConnected(a.connectionToClient) || !IsConnConnected(b.connectionToClient))
            {
                error = "Оба игрока должны быть подключены.";
                return false;
            }

            if (a.isVerifyingAccount || b.isVerifyingAccount)
            {
                error = "Аккаунт ещё проходит проверку, повторите через секунду.";
                return false;
            }

            if (string.IsNullOrWhiteSpace(a.accountEmail))
            {
                error = "Для трейдов войдите в верифицированный аккаунт Kaplao.";
                return false;
            }

            if (string.IsNullOrWhiteSpace(b.accountEmail))
            {
                error = $"Игрок {b.displayName} играет как гость и не может торговать.";
                return false;
            }

            if (string.Equals(a.accountEmail.Trim(), b.accountEmail.Trim(), StringComparison.OrdinalIgnoreCase))
            {
                error = "Нельзя торговать с самим собой.";
                return false;
            }

            return true;
        }

        bool IsConnectionBusy(NetworkConnectionToClient conn)
        {
            if (conn == null)
                return false;

            foreach (var kv in pendingInvites)
            {
                PendingInvite inv = kv.Value;
                if (inv != null && (inv.RequesterConn == conn || inv.TargetConn == conn))
                    return true;
            }

            foreach (var kv in activeSessions)
            {
                TradeSession s = kv.Value;
                if (s != null && (s.SideA.Conn == conn || s.SideB.Conn == conn))
                    return true;
            }

            NetworkPlayer player = ResolvePlayer(conn);
            if (player != null && IsAccountBusy(player.accountEmail))
                return true;

            return false;
        }

        bool IsAccountBusy(string email)
        {
            if (string.IsNullOrWhiteSpace(email))
                return false;

            string clean = email.Trim();
            foreach (var kv in pendingInvites)
            {
                PendingInvite inv = kv.Value;
                if (inv != null &&
                    (string.Equals(inv.RequesterEmail, clean, StringComparison.OrdinalIgnoreCase) ||
                     string.Equals(inv.TargetEmail, clean, StringComparison.OrdinalIgnoreCase)))
                {
                    return true;
                }
            }

            foreach (var kv in activeSessions)
            {
                TradeSession s = kv.Value;
                if (s == null)
                    continue;
                if (string.Equals(s.SideA?.Email, clean, StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(s.SideB?.Email, clean, StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }
            }

            return false;
        }

        bool TryGetNegotiatingSession(
            NetworkPlayer player,
            string tradeId,
            out TradeSession session,
            out TradeSide playerSide,
            out TradeSide partnerSide)
        {
            session = null;
            playerSide = null;
            partnerSide = null;

            if (player == null || player.connectionToClient == null || string.IsNullOrWhiteSpace(tradeId))
                return false;

            if (!activeSessions.TryGetValue(tradeId, out session) || session == null)
                return false;

            if (session.Phase != TradePhase.Negotiating)
                return false;

            if (session.SideA.Conn == player.connectionToClient)
            {
                playerSide = session.SideA;
                partnerSide = session.SideB;
                return true;
            }
            if (session.SideB.Conn == player.connectionToClient)
            {
                playerSide = session.SideB;
                partnerSide = session.SideA;
                return true;
            }

            return false;
        }

        static void ResetAntiScamLocks(TradeSession session)
        {
            session.SideA.Locked = false;
            session.SideB.Locked = false;
            session.SideA.Confirmed = false;
            session.SideB.Confirmed = false;
            session.ConfirmUnlockUnscaledTime = 0f;
        }

        IEnumerator LoadInventoriesAndOpenCoroutine(TradeSession session)
        {
            yield return StartCoroutine(FetchPlayerInventoryCoroutine(session.SideA));
            yield return StartCoroutine(FetchPlayerInventoryCoroutine(session.SideB));

            if (!activeSessions.ContainsKey(session.TradeId))
                yield break;

            if (!IsConnConnected(session.SideA.Conn) || !IsConnConnected(session.SideB.Conn))
            {
                CloseSession(session, "Один из игроков отключился.");
                yield break;
            }

            if (!session.SideA.InventoryLoaded || !session.SideB.InventoryLoaded)
            {
                string err = session.SideA.InventoryError ?? session.SideB.InventoryError ?? "Не удалось загрузить инвентарь.";
                CloseSession(session, $"Ошибка загрузки обмена: {err}");
                yield break;
            }

            session.Phase = TradePhase.Negotiating;
            SendSessionOpened(session.SideA, session.SideB, session);
            SendSessionOpened(session.SideB, session.SideA, session);
        }

        IEnumerator FetchPlayerInventoryCoroutine(TradeSide side)
        {
            string secret = DedicatedServerEconomyService.Instance != null
                ? DedicatedServerEconomyService.Instance.ResolveGameServerSecret()
                : string.Empty;
            string baseUrl = DedicatedServerEconomyService.Instance != null
                ? DedicatedServerEconomyService.Instance.ResolveWebsiteUrl()
                : KaplaoEconomyService.ResolveWebsiteUrl();

            if (string.IsNullOrWhiteSpace(secret))
            {
                side.InventoryError = "GameServerSecret is empty.";
                yield break;
            }

            string url = baseUrl + "/api/game/economy/player-inventory";
            string json = new JObject
            {
                ["email"] = side.Email ?? string.Empty
            }.ToString(Formatting.None);
            byte[] bytes = Encoding.UTF8.GetBytes(json);

            using (UnityWebRequest req = new UnityWebRequest(url, UnityWebRequest.kHttpVerbPOST))
            {
                req.uploadHandler = new UploadHandlerRaw(bytes);
                req.downloadHandler = new DownloadHandlerBuffer();
                req.SetRequestHeader("Content-Type", "application/json");
                req.SetRequestHeader("X-Kaplao-Game-Secret", secret);
                req.timeout = 12;

                yield return req.SendWebRequest();

                string body = req.downloadHandler != null ? req.downloadHandler.text : string.Empty;
                if (req.result != UnityWebRequest.Result.Success)
                {
                    side.InventoryError = ExtractError(body, req.error, req.responseCode);
                    yield break;
                }

                try
                {
                    JObject obj = JObject.Parse(body);
                    if (!(obj["ok"]?.Value<bool>() ?? false))
                    {
                        side.InventoryError = obj["error"]?.Value<string>() ?? "Inventory fetch failed.";
                        yield break;
                    }

                    side.SnapshotBalance = Math.Max(0L, obj["balance"]?.Value<long>() ?? 0L);
                    side.SnapshotItems.Clear();
                    side.SnapshotById.Clear();

                    if (obj["items"] is JArray arr)
                    {
                        for (int i = 0; i < arr.Count; i++)
                        {
                            KaplaoTradeItemSnapshot item = arr[i].ToObject<KaplaoTradeItemSnapshot>();
                            if (item != null && !string.IsNullOrWhiteSpace(item.id))
                            {
                                side.SnapshotItems.Add(item);
                                side.SnapshotById[item.id] = item;
                            }
                        }
                    }

                    side.InventoryLoaded = true;
                }
                catch (Exception ex)
                {
                    side.InventoryError = ex.Message;
                }
            }
        }

        IEnumerator ExecuteTradeCoroutine(TradeSession session)
        {
            string secret = DedicatedServerEconomyService.Instance != null
                ? DedicatedServerEconomyService.Instance.ResolveGameServerSecret()
                : string.Empty;
            string baseUrl = DedicatedServerEconomyService.Instance != null
                ? DedicatedServerEconomyService.Instance.ResolveWebsiteUrl()
                : KaplaoEconomyService.ResolveWebsiteUrl();

            if (string.IsNullOrWhiteSpace(secret))
            {
                CloseSession(session, "Ошибка сервера: отсутствует GameServerSecret.");
                yield break;
            }

            string url = baseUrl + "/api/game/economy/trade-execute";
            var payload = new JObject
            {
                ["playerA"] = new JObject
                {
                    ["email"] = session.SideA.Email ?? string.Empty,
                    ["nickname"] = session.SideA.Nickname ?? string.Empty,
                    ["itemIds"] = new JArray(session.SideA.OfferedItemIds),
                    ["coins"] = session.SideA.OfferedCoins
                },
                ["playerB"] = new JObject
                {
                    ["email"] = session.SideB.Email ?? string.Empty,
                    ["nickname"] = session.SideB.Nickname ?? string.Empty,
                    ["itemIds"] = new JArray(session.SideB.OfferedItemIds),
                    ["coins"] = session.SideB.OfferedCoins
                }
            };

            byte[] bytes = Encoding.UTF8.GetBytes(payload.ToString(Formatting.None));
            using (UnityWebRequest req = new UnityWebRequest(url, UnityWebRequest.kHttpVerbPOST))
            {
                req.uploadHandler = new UploadHandlerRaw(bytes);
                req.downloadHandler = new DownloadHandlerBuffer();
                req.SetRequestHeader("Content-Type", "application/json");
                req.SetRequestHeader("X-Kaplao-Game-Secret", secret);
                req.timeout = 15;

                yield return req.SendWebRequest();

                string body = req.downloadHandler != null ? req.downloadHandler.text : string.Empty;
                if (req.result != UnityWebRequest.Result.Success)
                {
                    string err = ExtractError(body, req.error, req.responseCode);
                    DedicatedServerLogBuffer.LogWarn($"[Trade] {session.SideA.Nickname} <-> {session.SideB.Nickname} failed: {err}");
                    CloseSession(session, $"Обмен отклонён: {err}");
                    yield break;
                }

                try
                {
                    JObject obj = JObject.Parse(body);
                    if (!(obj["ok"]?.Value<bool>() ?? false))
                    {
                        string err = obj["error"]?.Value<string>() ?? "Trade rejected.";
                        DedicatedServerLogBuffer.LogWarn($"[Trade] {session.SideA.Nickname} <-> {session.SideB.Nickname} rejected: {err}");
                        CloseSession(session, $"Обмен отклонён: {err}");
                        yield break;
                    }

                    string dbTradeId = obj["tradeId"]?.Value<string>() ?? session.TradeId;
                    DedicatedServerLogBuffer.LogInfo(
                        $"[Trade] {session.SideA.Nickname} <-> {session.SideB.Nickname} completed (id={dbTradeId}): " +
                        $"A[{session.SideA.OfferedItemIds.Count} items, {session.SideA.OfferedCoins} KC] <-> " +
                        $"B[{session.SideB.OfferedItemIds.Count} items, {session.SideB.OfferedCoins} KC]");

                    activeSessions.Remove(session.TradeId);

                    ApplyPostTradePlayerState(session.SideA, obj["playerA"] as JObject, session.SideB.Nickname);
                    ApplyPostTradePlayerState(session.SideB, obj["playerB"] as JObject, session.SideA.Nickname);
                }
                catch (Exception ex)
                {
                    DedicatedServerLogBuffer.LogWarn($"[Trade] Response parse error: {ex.Message}");
                    CloseSession(session, $"Ошибка обработки обмена: {ex.Message}");
                }
            }
        }

        static void ApplyPostTradePlayerState(TradeSide side, JObject stateJson, string partnerNick)
        {
            if (side == null || !IsConnConnected(side.Conn))
                return;

            NetworkPlayer np = ResolvePlayer(side.Conn);
            if (np == null)
                return;

            long newBalance = side.SnapshotBalance;
            string[] ownedSkins = np.serverOwnedSkinIds ?? Array.Empty<string>();
            string equippedPreset = np.nicknamePreset ?? "none";

            if (stateJson != null)
            {
                newBalance = stateJson["balance"]?.Value<long>() ?? newBalance;
                if (stateJson["ownedSkinIds"] is JArray skinArr)
                {
                    var list = new List<string>(skinArr.Count);
                    for (int i = 0; i < skinArr.Count; i++)
                    {
                        string s = skinArr[i]?.Value<string>();
                        if (!string.IsNullOrWhiteSpace(s))
                            list.Add(s.Trim().ToLowerInvariant());
                    }
                    ownedSkins = list.ToArray();
                }
                string rawPreset = stateJson["equippedNicknamePreset"]?.Value<string>();
                if (!string.IsNullOrWhiteSpace(rawPreset))
                    equippedPreset = rawPreset.Trim().ToLowerInvariant();
            }

            np.serverOwnedSkinIds = ownedSkins;
            np.nicknamePreset = equippedPreset;

            if (np.role == PlayerRole.Runner &&
                np.TryGetComponent(out RunnerAppearanceClient appearance) &&
                RunnerSkinCatalog.IsAdminSkinIndex(np.preferredSkinIndex) &&
                !RunnerSkinCatalog.OwnsAdminSkin(ownedSkins, np.preferredSkinIndex))
            {
                np.preferredSkinIndex = RunnerSkinPreference.RandomIndex;
                appearance.ServerAssignCharacter(np.preferredSkinIndex, ownedSkins, np.serverSkinOwnershipVerified, allowUnverifiedAdminSkin: false);
            }

            string summary = $"Обмен с {partnerNick} успешно завершён!";
            np.TargetTradeCompleted(side.Conn, true, summary, newBalance, ownedSkins, equippedPreset);
        }

        void SendSessionOpened(TradeSide viewer, TradeSide partner, TradeSession session)
        {
            if (viewer == null || partner == null || session == null || !IsConnConnected(viewer.Conn))
                return;

            NetworkPlayer np = ResolvePlayer(viewer.Conn);
            if (np == null)
                return;

            var dto = new KaplaoTradeSessionOpenPayload
            {
                tradeId = session.TradeId,
                partnerNickname = partner.Nickname,
                myBalance = viewer.SnapshotBalance,
                myInventory = viewer.SnapshotItems.ToArray(),
                state = BuildStateForViewer(viewer, partner, session)
            };

            string json = JsonConvert.SerializeObject(dto);
            if (json.Length <= DirectTradeOpenMaxChars && Encoding.UTF8.GetByteCount(json) <= DirectTradeOpenMaxChars)
            {
                np.TargetTradeSessionOpened(viewer.Conn, json);
                return;
            }

            np.TargetTradeSessionOpenBegin(viewer.Conn, session.TradeId, json.Length);
            int offset = 0;
            while (offset < json.Length)
            {
                int length = Math.Min(TradeOpenChunkChars, json.Length - offset);
                if (length > 1 && offset + length < json.Length && char.IsHighSurrogate(json[offset + length - 1]))
                    length--;
                np.TargetTradeSessionOpenChunk(viewer.Conn, session.TradeId, json.Substring(offset, length));
                offset += length;
            }
            np.TargetTradeSessionOpenFinish(viewer.Conn, session.TradeId);
        }

        void BroadcastTradeState(TradeSession session)
        {
            if (session == null)
                return;

            if (IsConnConnected(session.SideA.Conn))
            {
                NetworkPlayer npA = ResolvePlayer(session.SideA.Conn);
                npA?.TargetTradeStateUpdated(session.SideA.Conn, JsonConvert.SerializeObject(BuildStateForViewer(session.SideA, session.SideB, session)));
            }
            if (IsConnConnected(session.SideB.Conn))
            {
                NetworkPlayer npB = ResolvePlayer(session.SideB.Conn);
                npB?.TargetTradeStateUpdated(session.SideB.Conn, JsonConvert.SerializeObject(BuildStateForViewer(session.SideB, session.SideA, session)));
            }
        }

        static KaplaoTradeStatePayload BuildStateForViewer(TradeSide viewer, TradeSide partner, TradeSession session)
        {
            float delayRem = (session.SideA.Locked && session.SideB.Locked)
                ? Mathf.Max(0f, session.ConfirmUnlockUnscaledTime - Time.unscaledTime)
                : 0f;

            return new KaplaoTradeStatePayload
            {
                tradeId = session.TradeId,
                phase = session.Phase == TradePhase.Executing ? "Executing" : "Negotiating",
                myOfferedItems = ResolveSnapshots(viewer),
                myOfferedCoins = viewer.OfferedCoins,
                myLocked = viewer.Locked,
                myConfirmed = viewer.Confirmed,
                partnerOfferedItems = ResolveSnapshots(partner),
                partnerOfferedCoins = partner.OfferedCoins,
                partnerLocked = partner.Locked,
                partnerConfirmed = partner.Confirmed,
                confirmDelayRemainingSeconds = delayRem
            };
        }

        static KaplaoTradeItemSnapshot[] ResolveSnapshots(TradeSide side)
        {
            var list = new List<KaplaoTradeItemSnapshot>(side.OfferedItemIds.Count);
            for (int i = 0; i < side.OfferedItemIds.Count; i++)
            {
                if (side.SnapshotById.TryGetValue(side.OfferedItemIds[i], out KaplaoTradeItemSnapshot snap))
                    list.Add(snap);
            }
            return list.ToArray();
        }

        void CloseSession(TradeSession session, string reason)
        {
            if (session == null)
                return;

            activeSessions.Remove(session.TradeId);

            if (IsConnConnected(session.SideA.Conn))
                ResolvePlayer(session.SideA.Conn)?.TargetTradeClosed(session.SideA.Conn, reason);

            if (IsConnConnected(session.SideB.Conn))
                ResolvePlayer(session.SideB.Conn)?.TargetTradeClosed(session.SideB.Conn, reason);
        }

        static void SendFeedback(NetworkConnectionToClient conn, bool isError, string msg)
        {
            if (!IsConnConnected(conn) || string.IsNullOrWhiteSpace(msg))
                return;

            ResolvePlayer(conn)?.TargetTradeFeedback(conn, isError, msg);
        }

        static bool IsConnConnected(NetworkConnectionToClient conn)
        {
            return NetworkServer.active && conn != null && conn.isReady && conn.identity != null;
        }

        static NetworkPlayer ResolvePlayer(NetworkConnectionToClient conn)
        {
            return conn != null && conn.identity != null
                ? conn.identity.GetComponent<NetworkPlayer>()
                : null;
        }

        static string ExtractError(string body, string fallback, long statusCode)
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

            return !string.IsNullOrWhiteSpace(fallback) ? $"{fallback} ({statusCode})" : $"HTTP {statusCode}";
        }
    }
}
