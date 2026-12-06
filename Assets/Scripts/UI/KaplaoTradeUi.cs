using System;
using System.Collections.Generic;
using KaplaoGames.Network;
using KaplaoGames.Shared;
using KaplaoGames.UI.Animation;
using KaplaoGames.UI.Theme;
using Mirror;
using Newtonsoft.Json;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace KaplaoGames.UI
{
    /// <summary>
    /// Self-building in-game P2P Trade UI (Invite toast + 3-column Anti-Scam Modal).
    /// Instantiated onto the gameplay Canvas on demand so SampleScene sceneIds stay untouched.
    /// </summary>
    [DisallowMultipleComponent]
    public sealed class KaplaoTradeUi : MonoBehaviour
    {
        static KaplaoTradeUi instance;
        static int lastEscapeHandledFrame = -1;

        public static bool IsTradeModalOpen => instance != null && instance.isModalOpen;
        public static bool WasEscapeHandledThisFrame => Time.frameCount == lastEscapeHandledFrame;

        Canvas hostCanvas;
        TMP_FontAsset cachedCyrillicFont;

        // Invite Popup
        GameObject inviteRoot;
        TextMeshProUGUI inviteText;
        TextMeshProUGUI inviteAcceptButtonText;
        TextMeshProUGUI inviteDeclineButtonText;
        string activeInviteTradeId;
        string activeInviteRequesterNick;
        float activeInviteExpireAt;

        // Trade Modal
        GameObject modalBackdrop;
        GameObject modalPanel;
        TextMeshProUGUI headerTitleText;
        TextMeshProUGUI headerBalanceText;
        Transform inventoryListContent;
        Transform myOfferListContent;
        Transform partnerOfferListContent;
        TextMeshProUGUI leftColumnHeaderText;
        TextMeshProUGUI centerColumnHeaderText;
        TextMeshProUGUI partnerColumnHeaderText;
        TextMeshProUGUI coinsLabelText;
        TMP_InputField coinsInputField;
        TextMeshProUGUI myLockBadgeText;
        TextMeshProUGUI partnerCoinsBadgeText;
        TextMeshProUGUI partnerLockBadgeText;
        Button lockButton;
        TextMeshProUGUI lockButtonText;
        Button confirmButton;
        TextMeshProUGUI confirmButtonText;
        Button cancelButton;
        TextMeshProUGUI cancelButtonText;

        readonly List<GameObject> spawnedInventoryRows = new List<GameObject>();
        readonly List<GameObject> spawnedMyOfferRows = new List<GameObject>();
        readonly List<GameObject> spawnedPartnerOfferRows = new List<GameObject>();

        bool isModalOpen;
        KaplaoTradeSessionOpenPayload sessionData;
        KaplaoTradeStatePayload currentState;
        float confirmReadyUnscaledTime;
        float confirmClickCooldownUntil;
        bool isProgrammaticCoinUpdate;
        bool hasPendingCoinEdit;
        float pendingCoinSendAt;
        long lastSentCoins;
        bool hasCachedActionButtonState;
        string lastBtnPhase;
        bool lastMyLocked;
        bool lastPartnerLocked;
        bool lastMyConfirmed;
        bool lastAnyOffered;
        int lastCountdownSec = -1;
        bool lastConfirmDebounce;
        int lastInviteCountdownSec = -1;

        public static void ShowInvite(string tradeId, string requesterNickname, float expiresInSeconds)
        {
            KaplaoTradeUi ui = EnsureInstance();
            if (ui != null)
                ui.DisplayInvite(tradeId, requesterNickname, expiresInSeconds);
        }

        public static void OpenSession(string snapshotJson)
        {
            KaplaoTradeUi ui = EnsureInstance();
            if (ui != null)
                ui.DisplaySession(snapshotJson);
        }

        public static void UpdateState(string stateJson)
        {
            if (instance != null)
                instance.ApplyStateJson(stateJson);
        }

        public static void HandleCompleted(
            bool success,
            string summaryText,
            long newBalance,
            string[] ownedSkinIds,
            string equippedNicknamePreset)
        {
            KaplaoEconomyService.SetCachedBalance(newBalance);
            if (ownedSkinIds != null)
                RunnerSkinPreference.SetOwnedAdminSkinIds(ownedSkinIds);
            if (!string.IsNullOrWhiteSpace(equippedNicknamePreset))
                PlayerSession.SetCachedNicknamePreset(equippedNicknamePreset);

            if (instance != null)
                instance.CloseAll();

            if (!string.IsNullOrWhiteSpace(summaryText))
            {
                if (success)
                    KaplaoUiToast.ShowSuccess(summaryText);
                else
                    KaplaoUiToast.ShowError(summaryText);
            }

            KaplaoEconomyService.FetchOverview();
        }

        public static void HandleClosed(string reason)
        {
            if (instance != null)
                instance.CloseAll();

            if (!string.IsNullOrWhiteSpace(reason))
                KaplaoUiToast.ShowWarning(reason);
        }

        public static void CancelActiveFromEscape()
        {
            if (instance == null || !instance.isModalOpen)
                return;

            lastEscapeHandledFrame = Time.frameCount;
            instance.OnCancelClicked();
        }

        static KaplaoTradeUi EnsureInstance()
        {
            if (instance != null)
                return instance;

            instance = FindFirstObjectByType<KaplaoTradeUi>();
            if (instance != null)
                return instance;

            Canvas canvas = FindGameplayCanvas();
            if (canvas == null)
                return null;

            GameObject host = new GameObject("KaplaoTradeUiRoot", typeof(RectTransform));
            host.transform.SetParent(canvas.transform, false);
            RectTransform rt = host.GetComponent<RectTransform>();
            rt.anchorMin = Vector2.zero;
            rt.anchorMax = Vector2.one;
            rt.offsetMin = Vector2.zero;
            rt.offsetMax = Vector2.zero;

            instance = host.AddComponent<KaplaoTradeUi>();
            instance.hostCanvas = canvas;
            return instance;
        }

        static Canvas FindGameplayCanvas()
        {
            Canvas[] canvases = FindObjectsByType<Canvas>(FindObjectsInactive.Include, FindObjectsSortMode.None);
            Canvas fallback = null;
            for (int i = 0; i < canvases.Length; i++)
            {
                Canvas c = canvases[i];
                if (c == null) continue;
                if (string.Equals(c.name, "DeveloperChatCanvas", StringComparison.OrdinalIgnoreCase))
                    continue;
                if (string.Equals(c.name, "Canvas", StringComparison.OrdinalIgnoreCase) ||
                    c.transform.Find("PauseMenuRoot") != null ||
                    c.transform.Find("HostModerationPanel") != null)
                {
                    return c;
                }
                if (fallback == null)
                    fallback = c;
            }
            return fallback;
        }

        void Awake()
        {
            if (instance != null && instance != this)
            {
                Destroy(gameObject);
                return;
            }
            instance = this;
            if (hostCanvas == null)
                hostCanvas = GetComponentInParent<Canvas>();
        }

        void OnEnable()
        {
            LanguagePreference.Changed += OnLanguageChanged;
        }

        void OnDisable()
        {
            LanguagePreference.Changed -= OnLanguageChanged;
            hasPendingCoinEdit = false;
        }

        void OnDestroy()
        {
            LanguagePreference.Changed -= OnLanguageChanged;
            if (instance == this)
                instance = null;
        }

        void OnLanguageChanged()
        {
            if (this == null)
                return;

            if (inviteAcceptButtonText != null)
                inviteAcceptButtonText.text = GameLocalization.Get("Accept");
            if (inviteDeclineButtonText != null)
                inviteDeclineButtonText.text = GameLocalization.Get("Decline");

            if (inviteRoot != null && inviteRoot.activeSelf && inviteText != null)
            {
                lastInviteCountdownSec = -1;
                int sec = Mathf.Max(1, Mathf.CeilToInt(activeInviteExpireAt - Time.unscaledTime));
                inviteText.text = GameLocalization.Format("Trade Invite Countdown", activeInviteRequesterNick, sec);
            }

            if (leftColumnHeaderText != null)
                leftColumnHeaderText.text = GameLocalization.Get("My Inventory");
            if (centerColumnHeaderText != null)
                centerColumnHeaderText.text = GameLocalization.Get("My Offer");
            if (coinsLabelText != null)
                coinsLabelText.text = GameLocalization.Get("Add KC Label");
            if (cancelButtonText != null)
                cancelButtonText.text = GameLocalization.Get("Action Cancel");

            if (isModalOpen && sessionData != null && currentState != null)
            {
                if (headerTitleText != null)
                    headerTitleText.text = GameLocalization.Format("Trade With", sessionData.partnerNickname ?? string.Empty);
                if (headerBalanceText != null)
                    headerBalanceText.text = GameLocalization.Format("Balance Label", KaplaoEconomyService.FormatKc(sessionData.myBalance));
                if (partnerColumnHeaderText != null)
                    partnerColumnHeaderText.text = GameLocalization.Format("Partner Offer With Name", sessionData.partnerNickname ?? string.Empty);

                ResetActionButtonCache();
                RebuildTradeColumns();
                UpdateActionButtons();
            }
            else
            {
                if (headerTitleText != null)
                    headerTitleText.text = GameLocalization.Get("Trade Header");
                if (headerBalanceText != null)
                    headerBalanceText.text = GameLocalization.Format("Balance Label", "0 KC");
                if (partnerColumnHeaderText != null)
                    partnerColumnHeaderText.text = GameLocalization.Get("Partner Offer");
                if (partnerCoinsBadgeText != null)
                    partnerCoinsBadgeText.text = GameLocalization.Format("Offered KC Label", "0 KC");
                if (myLockBadgeText != null)
                    myLockBadgeText.text = GameLocalization.Get("Trade My Editing");
                if (partnerLockBadgeText != null)
                    partnerLockBadgeText.text = GameLocalization.Get("Trade Partner Choosing");
                if (lockButtonText != null)
                    lockButtonText.text = GameLocalization.Get("Trade Lock");
                if (confirmButtonText != null)
                    confirmButtonText.text = GameLocalization.Get("Trade Confirm");
            }
        }

        void Update()
        {
            if (inviteRoot != null && inviteRoot.activeSelf)
            {
                float rem = activeInviteExpireAt - Time.unscaledTime;
                if (rem <= 0f)
                {
                    inviteRoot.SetActive(false);
                    activeInviteTradeId = null;
                }
                else if (inviteText != null)
                {
                    int sec = Mathf.CeilToInt(rem);
                    if (sec != lastInviteCountdownSec)
                    {
                        lastInviteCountdownSec = sec;
                        inviteText.text = GameLocalization.Format("Trade Invite Countdown", activeInviteRequesterNick, sec);
                    }
                }
            }

            if (!isModalOpen)
                return;

            Cursor.visible = true;
            Cursor.lockState = CursorLockMode.None;

            if (hasPendingCoinEdit && Time.unscaledTime >= pendingCoinSendAt)
            {
                FlushPendingCoinInput();
            }

            UpdateActionButtons();
        }

        void DisplayInvite(string tradeId, string requesterNick, float expiresInSeconds)
        {
            EnsureInviteUi();
            activeInviteTradeId = tradeId;
            activeInviteRequesterNick = string.IsNullOrWhiteSpace(requesterNick)
                ? GameLocalization.Get("Player Fallback")
                : requesterNick;
            activeInviteExpireAt = Time.unscaledTime + Mathf.Max(1f, expiresInSeconds);
            lastInviteCountdownSec = Mathf.CeilToInt(Mathf.Max(1f, expiresInSeconds));

            if (inviteText != null)
                inviteText.text = GameLocalization.Format("Trade Invite Countdown", activeInviteRequesterNick, lastInviteCountdownSec);

            transform.SetAsLastSibling();
            inviteRoot.SetActive(true);
            inviteRoot.transform.SetAsLastSibling();
        }

        void DisplaySession(string snapshotJson)
        {
            if (string.IsNullOrWhiteSpace(snapshotJson))
                return;

            KaplaoTradeSessionOpenPayload payload;
            try
            {
                payload = JsonConvert.DeserializeObject<KaplaoTradeSessionOpenPayload>(snapshotJson);
            }
            catch (Exception ex)
            {
                Debug.LogWarning($"[KaplaoTradeUi] Failed to parse session payload: {ex.Message}");
                return;
            }

            if (payload == null || string.IsNullOrWhiteSpace(payload.tradeId))
                return;

            if (inviteRoot != null)
                inviteRoot.SetActive(false);

            EnsureModalUi();
            sessionData = payload;
            currentState = payload.state ?? new KaplaoTradeStatePayload { tradeId = payload.tradeId };
            lastSentCoins = currentState.myOfferedCoins;
            hasPendingCoinEdit = false;
            confirmClickCooldownUntil = 0f;

            if (headerTitleText != null)
                headerTitleText.text = GameLocalization.Format("Trade With", payload.partnerNickname ?? string.Empty);
            if (headerBalanceText != null)
                headerBalanceText.text = GameLocalization.Format("Balance Label", KaplaoEconomyService.FormatKc(payload.myBalance));
            if (partnerColumnHeaderText != null)
                partnerColumnHeaderText.text = GameLocalization.Format("Partner Offer With Name", payload.partnerNickname ?? string.Empty);

            isModalOpen = true;
            transform.SetAsLastSibling();
            modalBackdrop.SetActive(true);
            modalBackdrop.transform.SetAsLastSibling();

            ResetActionButtonCache();
            SyncCoinsInputFromServer(currentState.myOfferedCoins);
            RebuildTradeColumns();
            UpdateConfirmTiming();
            UpdateActionButtons();
        }

        void ApplyStateJson(string stateJson)
        {
            if (!isModalOpen || string.IsNullOrWhiteSpace(stateJson))
                return;

            KaplaoTradeStatePayload next;
            try
            {
                next = JsonConvert.DeserializeObject<KaplaoTradeStatePayload>(stateJson);
            }
            catch
            {
                return;
            }

            if (next == null || sessionData == null || !string.Equals(next.tradeId, sessionData.tradeId, StringComparison.Ordinal))
                return;

            currentState = next;
            lastSentCoins = next.myOfferedCoins;
            if (coinsInputField == null || !coinsInputField.isFocused)
                SyncCoinsInputFromServer(next.myOfferedCoins);

            RebuildTradeColumns();
            UpdateConfirmTiming();
            UpdateActionButtons();
        }

        void CloseAll()
        {
            isModalOpen = false;
            hasPendingCoinEdit = false;
            confirmClickCooldownUntil = 0f;
            sessionData = null;
            currentState = null;
            activeInviteTradeId = null;
            lastInviteCountdownSec = -1;
            ResetActionButtonCache();

            if (inviteRoot != null)
                inviteRoot.SetActive(false);
            if (modalBackdrop != null)
                modalBackdrop.SetActive(false);

            ClearRows(spawnedInventoryRows);
            ClearRows(spawnedMyOfferRows);
            ClearRows(spawnedPartnerOfferRows);
        }

        void UpdateConfirmTiming()
        {
            if (currentState != null && currentState.myLocked && currentState.partnerLocked && currentState.confirmDelayRemainingSeconds > 0f)
                confirmReadyUnscaledTime = Time.unscaledTime + currentState.confirmDelayRemainingSeconds;
            else if (currentState != null && currentState.myLocked && currentState.partnerLocked)
                confirmReadyUnscaledTime = Mathf.Min(confirmReadyUnscaledTime, Time.unscaledTime);
            else
                confirmReadyUnscaledTime = 0f;
        }

        void RebuildTradeColumns()
        {
            if (sessionData == null || currentState == null)
                return;

            ClearRows(spawnedInventoryRows);
            ClearRows(spawnedMyOfferRows);
            ClearRows(spawnedPartnerOfferRows);

            bool executing = string.Equals(currentState.phase, "Executing", StringComparison.OrdinalIgnoreCase);

            var offeredSet = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (currentState.myOfferedItems != null)
            {
                for (int i = 0; i < currentState.myOfferedItems.Length; i++)
                {
                    if (currentState.myOfferedItems[i] != null && !string.IsNullOrEmpty(currentState.myOfferedItems[i].id))
                        offeredSet.Add(currentState.myOfferedItems[i].id);
                }
            }

            // Left column: My tradeable inventory
            KaplaoTradeItemSnapshot[] myInv = sessionData.myInventory ?? Array.Empty<KaplaoTradeItemSnapshot>();
            if (myInv.Length == 0)
            {
                CreateListInfoRow(inventoryListContent, spawnedInventoryRows, GameLocalization.Get("Trade No Items"));
            }
            else
            {
                for (int i = 0; i < myInv.Length; i++)
                {
                    KaplaoTradeItemSnapshot item = myInv[i];
                    if (item == null) continue;
                    bool selected = offeredSet.Contains(item.id);
                    CreateItemRow(
                        inventoryListContent,
                        spawnedInventoryRows,
                        item,
                        selected ? GameLocalization.Get("Trade In Offer") : GameLocalization.Get("Trade Add Item"),
                        selected,
                        interactable: !executing,
                        onClick: () => OnInventoryItemClicked(item.id));
                }
            }

            // Center column: My offered items
            KaplaoTradeItemSnapshot[] myOffered = currentState.myOfferedItems ?? Array.Empty<KaplaoTradeItemSnapshot>();
            if (myOffered.Length == 0)
            {
                CreateListInfoRow(myOfferListContent, spawnedMyOfferRows, GameLocalization.Get("Trade None Selected"));
            }
            else
            {
                for (int i = 0; i < myOffered.Length; i++)
                {
                    KaplaoTradeItemSnapshot item = myOffered[i];
                    if (item == null) continue;
                    CreateItemRow(
                        myOfferListContent,
                        spawnedMyOfferRows,
                        item,
                        GameLocalization.Get("Trade Remove Item"),
                        highlighted: true,
                        interactable: !executing,
                        onClick: () => OnInventoryItemClicked(item.id));
                }
            }

            // Right column: Partner's offered items
            KaplaoTradeItemSnapshot[] partnerOffered = currentState.partnerOfferedItems ?? Array.Empty<KaplaoTradeItemSnapshot>();
            if (partnerOffered.Length == 0)
            {
                CreateListInfoRow(partnerOfferListContent, spawnedPartnerOfferRows, GameLocalization.Get("Trade Partner None"));
            }
            else
            {
                for (int i = 0; i < partnerOffered.Length; i++)
                {
                    KaplaoTradeItemSnapshot item = partnerOffered[i];
                    if (item == null) continue;
                    CreateItemRow(
                        partnerOfferListContent,
                        spawnedPartnerOfferRows,
                        item,
                        string.Empty,
                        highlighted: true,
                        interactable: false,
                        onClick: null);
                }
            }

            if (partnerCoinsBadgeText != null)
                partnerCoinsBadgeText.text = GameLocalization.Format("Offered KC Label", KaplaoEconomyService.FormatKc(currentState.partnerOfferedCoins));

            if (myLockBadgeText != null)
            {
                myLockBadgeText.text = currentState.myConfirmed
                    ? GameLocalization.Get("Trade My Confirmed")
                    : currentState.myLocked
                        ? GameLocalization.Get("Trade My Locked")
                        : GameLocalization.Get("Trade My Editing");
                myLockBadgeText.color = currentState.myConfirmed
                    ? new Color(0x34 / 255f, 0xD3 / 255f, 0x99 / 255f, 1f)
                    : currentState.myLocked
                        ? new Color(0x38 / 255f, 0xBD / 255f, 0xF8 / 255f, 1f)
                        : new Color(0x94 / 255f, 0xA3 / 255f, 0xB8 / 255f, 1f);
            }

            if (partnerLockBadgeText != null)
            {
                partnerLockBadgeText.text = currentState.partnerConfirmed
                    ? GameLocalization.Get("Trade Partner Confirmed")
                    : currentState.partnerLocked
                        ? GameLocalization.Get("Trade Partner Locked")
                        : GameLocalization.Get("Trade Partner Choosing");
                partnerLockBadgeText.color = currentState.partnerConfirmed
                    ? new Color(0x34 / 255f, 0xD3 / 255f, 0x99 / 255f, 1f)
                    : currentState.partnerLocked
                        ? new Color(0x38 / 255f, 0xBD / 255f, 0xF8 / 255f, 1f)
                        : new Color(0x94 / 255f, 0xA3 / 255f, 0xB8 / 255f, 1f);
            }

            if (coinsInputField != null)
                coinsInputField.interactable = !executing;
        }

        void ResetActionButtonCache()
        {
            hasCachedActionButtonState = false;
            lastBtnPhase = null;
            lastMyLocked = false;
            lastPartnerLocked = false;
            lastMyConfirmed = false;
            lastAnyOffered = false;
            lastCountdownSec = -1;
            lastConfirmDebounce = false;
        }

        void UpdateActionButtons()
        {
            if (currentState == null)
                return;

            string phase = currentState.phase ?? string.Empty;
            bool executing = string.Equals(phase, "Executing", StringComparison.OrdinalIgnoreCase);
            bool myLocked = currentState.myLocked;
            bool partnerLocked = currentState.partnerLocked;
            bool myConfirmed = currentState.myConfirmed;
            bool anyOffered =
                (currentState.myOfferedItems != null && currentState.myOfferedItems.Length > 0) ||
                (currentState.partnerOfferedItems != null && currentState.partnerOfferedItems.Length > 0) ||
                currentState.myOfferedCoins > 0 ||
                currentState.partnerOfferedCoins > 0;

            int countdownSec = 0;
            if (!executing && !myConfirmed && myLocked && partnerLocked)
            {
                float rem = confirmReadyUnscaledTime - Time.unscaledTime;
                if (rem > 0f)
                    countdownSec = Mathf.CeilToInt(rem);
            }

            bool confirmDebouncing = !executing && !myConfirmed && myLocked && partnerLocked &&
                                     countdownSec <= 0 && Time.unscaledTime < confirmClickCooldownUntil;

            if (hasCachedActionButtonState &&
                string.Equals(phase, lastBtnPhase, StringComparison.OrdinalIgnoreCase) &&
                myLocked == lastMyLocked &&
                partnerLocked == lastPartnerLocked &&
                myConfirmed == lastMyConfirmed &&
                anyOffered == lastAnyOffered &&
                countdownSec == lastCountdownSec &&
                confirmDebouncing == lastConfirmDebounce)
            {
                return;
            }

            hasCachedActionButtonState = true;
            lastBtnPhase = phase;
            lastMyLocked = myLocked;
            lastPartnerLocked = partnerLocked;
            lastMyConfirmed = myConfirmed;
            lastAnyOffered = anyOffered;
            lastCountdownSec = countdownSec;
            lastConfirmDebounce = confirmDebouncing;

            if (cancelButton != null)
                cancelButton.interactable = !executing;

            if (lockButton != null && lockButtonText != null)
            {
                lockButton.interactable = !executing;
                if (myLocked)
                {
                    lockButtonText.text = GameLocalization.Get("Trade Unlock");
                    KaplaoUiStyler.StyleButton(lockButton, KaplaoButtonVariant.Secondary, forceReplaceSprite: true);
                }
                else
                {
                    lockButtonText.text = GameLocalization.Get("Trade Lock");
                    KaplaoUiStyler.StyleButton(lockButton, KaplaoButtonVariant.Primary, forceReplaceSprite: true);
                }
            }

            if (confirmButton != null && confirmButtonText != null)
            {
                if (executing)
                {
                    confirmButton.interactable = false;
                    confirmButtonText.text = GameLocalization.Get("Trade Executing");
                    KaplaoUiStyler.StyleButton(confirmButton, KaplaoButtonVariant.Secondary, forceReplaceSprite: true);
                }
                else if (myConfirmed)
                {
                    confirmButton.interactable = false;
                    confirmButtonText.text = GameLocalization.Get("Trade Waiting Partner");
                    KaplaoUiStyler.StyleButton(confirmButton, KaplaoButtonVariant.Secondary, forceReplaceSprite: true);
                }
                else if (!myLocked || !partnerLocked)
                {
                    confirmButton.interactable = false;
                    confirmButtonText.text = GameLocalization.Get("Trade Confirm");
                    KaplaoUiStyler.StyleButton(confirmButton, KaplaoButtonVariant.Ghost, forceReplaceSprite: true);
                }
                else if (countdownSec > 0)
                {
                    confirmButton.interactable = false;
                    confirmButtonText.text = GameLocalization.Format("Trade Confirm Countdown", countdownSec);
                    KaplaoUiStyler.StyleButton(confirmButton, KaplaoButtonVariant.Secondary, forceReplaceSprite: true);
                }
                else
                {
                    confirmButton.interactable = anyOffered && !confirmDebouncing;
                    confirmButtonText.text = GameLocalization.Get("Trade Confirm");
                    KaplaoUiStyler.StyleButton(
                        confirmButton,
                        anyOffered ? KaplaoButtonVariant.Success : KaplaoButtonVariant.Ghost,
                        forceReplaceSprite: true);
                }
            }
        }

        void OnInventoryItemClicked(string inventoryItemId)
        {
            if (!isModalOpen || sessionData == null || currentState == null)
                return;
            if (string.Equals(currentState.phase, "Executing", StringComparison.OrdinalIgnoreCase))
                return;

            FlushPendingCoinInput();
            LocalNetworkPlayer()?.CmdTradeToggleItem(sessionData.tradeId, inventoryItemId);
        }

        void OnCoinsInputChanged(string raw)
        {
            if (isProgrammaticCoinUpdate || !isModalOpen || sessionData == null)
                return;

            hasPendingCoinEdit = true;
            pendingCoinSendAt = Time.unscaledTime + 0.35f;
        }

        void OnCoinsInputEndEdit(string raw)
        {
            if (isProgrammaticCoinUpdate || !isModalOpen || sessionData == null)
                return;

            FlushPendingCoinInput();
        }

        void FlushPendingCoinInput()
        {
            hasPendingCoinEdit = false;
            if (!isModalOpen || sessionData == null || coinsInputField == null)
                return;

            string raw = (coinsInputField.text ?? string.Empty).Trim();
            long parsed = 0;
            if (!string.IsNullOrEmpty(raw))
                long.TryParse(raw, out parsed);

            long clamped = Math.Max(0L, Math.Min(parsed, sessionData.myBalance));
            if (parsed != clamped)
                SyncCoinsInputFromServer(clamped);

            if (clamped == lastSentCoins)
                return;

            lastSentCoins = clamped;
            LocalNetworkPlayer()?.CmdTradeSetCoins(sessionData.tradeId, clamped);
        }

        void SyncCoinsInputFromServer(long amount)
        {
            if (coinsInputField == null)
                return;

            isProgrammaticCoinUpdate = true;
            coinsInputField.text = amount > 0 ? amount.ToString() : "0";
            isProgrammaticCoinUpdate = false;
        }

        void OnLockClicked()
        {
            if (!isModalOpen || sessionData == null || currentState == null)
                return;
            if (string.Equals(currentState.phase, "Executing", StringComparison.OrdinalIgnoreCase))
                return;

            FlushPendingCoinInput();
            LocalNetworkPlayer()?.CmdTradeSetLock(sessionData.tradeId, !currentState.myLocked);
        }

        void OnConfirmClicked()
        {
            if (!isModalOpen || sessionData == null || currentState == null)
                return;
            if (string.Equals(currentState.phase, "Executing", StringComparison.OrdinalIgnoreCase) ||
                currentState.myConfirmed || !currentState.myLocked || !currentState.partnerLocked ||
                Time.unscaledTime < confirmReadyUnscaledTime ||
                Time.unscaledTime < confirmClickCooldownUntil)
            {
                return;
            }

            confirmClickCooldownUntil = Time.unscaledTime + 1.0f;
            UpdateActionButtons();

            LocalNetworkPlayer()?.CmdTradeConfirm(sessionData.tradeId);
        }

        void OnCancelClicked()
        {
            string tid = sessionData?.tradeId;
            CloseAll();
            if (!string.IsNullOrWhiteSpace(tid))
                LocalNetworkPlayer()?.CmdTradeCancel(tid);
        }

        static NetworkPlayer LocalNetworkPlayer()
        {
            if (!NetworkClient.active || NetworkClient.localPlayer == null)
                return null;
            return NetworkClient.localPlayer.GetComponent<NetworkPlayer>();
        }

        // ====================================================================
        // UI Hierarchy Builders (Deep Slate + Electric Cyan + Cyrillic TMP)
        // ====================================================================

        void EnsureInviteUi()
        {
            if (inviteRoot != null)
                return;

            inviteRoot = new GameObject("TradeInvitePopup", typeof(RectTransform), typeof(Image));
            inviteRoot.transform.SetParent(transform, false);
            RectTransform rt = inviteRoot.GetComponent<RectTransform>();
            rt.anchorMin = new Vector2(1f, 1f);
            rt.anchorMax = new Vector2(1f, 1f);
            rt.pivot = new Vector2(1f, 1f);
            rt.anchoredPosition = new Vector2(-20f, -20f);
            rt.sizeDelta = new Vector2(360f, 118f);

            KaplaoUiStyler.StylePanel(inviteRoot, withShadow: true, withHeaderGlow: true, forceReplaceSprite: true);

            inviteText = CreateText(
                inviteRoot.transform,
                "InviteLabel",
                GameLocalization.Get("Trade Invite Title"),
                14.5f,
                FontStyles.Bold,
                new Color(0xF8 / 255f, 0xFA / 255f, 0xFC / 255f, 1f),
                new Vector2(0f, 0.45f),
                new Vector2(1f, 1f),
                new Vector2(14f, 4f),
                new Vector2(-14f, -10f));
            inviteText.alignment = TextAlignmentOptions.MidlineLeft;
            inviteText.textWrappingMode = TextWrappingModes.Normal;

            Button acceptBtn = CreateStyledButton(
                inviteRoot.transform,
                "AcceptButton",
                GameLocalization.Get("Accept"),
                KaplaoButtonVariant.Success,
                new Vector2(0f, 0f),
                new Vector2(0.49f, 0.44f),
                new Vector2(14f, 12f),
                new Vector2(-6f, -4f),
                () =>
                {
                    string tid = activeInviteTradeId;
                    inviteRoot.SetActive(false);
                    activeInviteTradeId = null;
                    if (!string.IsNullOrWhiteSpace(tid))
                        LocalNetworkPlayer()?.CmdRespondTradeInvite(tid, true);
                });
            acceptBtn.interactable = true;
            inviteAcceptButtonText = acceptBtn.transform.Find("Text")?.GetComponent<TextMeshProUGUI>();

            Button declineBtn = CreateStyledButton(
                inviteRoot.transform,
                "DeclineButton",
                GameLocalization.Get("Decline"),
                KaplaoButtonVariant.Danger,
                new Vector2(0.51f, 0f),
                new Vector2(1f, 0.44f),
                new Vector2(6f, 12f),
                new Vector2(-14f, -4f),
                () =>
                {
                    string tid = activeInviteTradeId;
                    inviteRoot.SetActive(false);
                    activeInviteTradeId = null;
                    if (!string.IsNullOrWhiteSpace(tid))
                        LocalNetworkPlayer()?.CmdRespondTradeInvite(tid, false);
                });
            declineBtn.interactable = true;
            inviteDeclineButtonText = declineBtn.transform.Find("Text")?.GetComponent<TextMeshProUGUI>();

            inviteRoot.SetActive(false);
        }

        void EnsureModalUi()
        {
            if (modalBackdrop != null)
                return;

            modalBackdrop = new GameObject("TradeModalBackdrop", typeof(RectTransform), typeof(Image));
            modalBackdrop.transform.SetParent(transform, false);
            RectTransform bRt = modalBackdrop.GetComponent<RectTransform>();
            bRt.anchorMin = Vector2.zero;
            bRt.anchorMax = Vector2.one;
            bRt.offsetMin = Vector2.zero;
            bRt.offsetMax = Vector2.zero;
            Image bImg = modalBackdrop.GetComponent<Image>();
            KaplaoUiStyler.StyleBackdrop(bImg);

            modalPanel = new GameObject("TradeModalPanel", typeof(RectTransform), typeof(Image));
            modalPanel.transform.SetParent(modalBackdrop.transform, false);
            RectTransform pRt = modalPanel.GetComponent<RectTransform>();
            pRt.anchorMin = new Vector2(0.06f, 0.08f);
            pRt.anchorMax = new Vector2(0.94f, 0.92f);
            pRt.offsetMin = Vector2.zero;
            pRt.offsetMax = Vector2.zero;
            KaplaoUiStyler.StylePanel(modalPanel, withShadow: true, withHeaderGlow: true, forceReplaceSprite: true);

            // Header
            GameObject header = new GameObject("Header", typeof(RectTransform));
            header.transform.SetParent(modalPanel.transform, false);
            RectTransform hRt = header.GetComponent<RectTransform>();
            hRt.anchorMin = new Vector2(0f, 1f);
            hRt.anchorMax = new Vector2(1f, 1f);
            hRt.offsetMin = new Vector2(20f, -62f);
            hRt.offsetMax = new Vector2(-20f, -12f);

            headerTitleText = CreateText(header.transform, "Title", GameLocalization.Get("Trade Header"), 22f, FontStyles.Bold,
                new Color(0xF8 / 255f, 0xFA / 255f, 0xFC / 255f, 1f),
                new Vector2(0f, 0f), new Vector2(0.55f, 1f), Vector2.zero, Vector2.zero);
            headerTitleText.alignment = TextAlignmentOptions.MidlineLeft;

            headerBalanceText = CreateText(header.transform, "Balance", GameLocalization.Format("Balance Label", "0 KC"), 15f, FontStyles.Bold,
                new Color(0xFB / 255f, 0xBF / 255f, 0x24 / 255f, 1f),
                new Vector2(0.55f, 0f), new Vector2(0.84f, 1f), Vector2.zero, new Vector2(-10f, 0f));
            headerBalanceText.alignment = TextAlignmentOptions.MidlineRight;

            cancelButton = CreateStyledButton(header.transform, "CancelButton", GameLocalization.Get("Action Cancel"), KaplaoButtonVariant.Danger,
                new Vector2(0.85f, 0.1f), new Vector2(1f, 0.9f), Vector2.zero, Vector2.zero, OnCancelClicked);
            cancelButtonText = cancelButton.transform.Find("Text")?.GetComponent<TextMeshProUGUI>();

            // 3 Columns Container
            GameObject columnsRow = new GameObject("ColumnsRow", typeof(RectTransform), typeof(HorizontalLayoutGroup));
            columnsRow.transform.SetParent(modalPanel.transform, false);
            RectTransform crRt = columnsRow.GetComponent<RectTransform>();
            crRt.anchorMin = new Vector2(0f, 0f);
            crRt.anchorMax = new Vector2(1f, 1f);
            crRt.offsetMin = new Vector2(18f, 74f);
            crRt.offsetMax = new Vector2(-18f, -68f);

            HorizontalLayoutGroup hlg = columnsRow.GetComponent<HorizontalLayoutGroup>();
            hlg.spacing = 12f;
            hlg.childControlWidth = true;
            hlg.childControlHeight = true;
            hlg.childForceExpandWidth = true;
            hlg.childForceExpandHeight = true;

            // Left Column: My Inventory
            GameObject leftCol = CreateColumnCard(columnsRow.transform, "LeftInventoryCol", GameLocalization.Get("My Inventory"));
            leftColumnHeaderText = leftCol.transform.Find("ColHeader")?.GetComponent<TextMeshProUGUI>();
            inventoryListContent = CreateScrollContent(leftCol.transform, 14f, -42f);

            // Center Column: My Offer
            GameObject centerCol = CreateColumnCard(columnsRow.transform, "CenterMyOfferCol", GameLocalization.Get("My Offer"));
            centerColumnHeaderText = centerCol.transform.Find("ColHeader")?.GetComponent<TextMeshProUGUI>();
            myOfferListContent = CreateScrollContent(centerCol.transform, 108f, -42f);

            coinsLabelText = CreateText(centerCol.transform, "CoinsLabel", GameLocalization.Get("Add KC Label"), 13f, FontStyles.Bold,
                new Color(0xFB / 255f, 0xBF / 255f, 0x24 / 255f, 1f),
                new Vector2(0f, 0f), new Vector2(0.45f, 0f), new Vector2(12f, 44f), new Vector2(-4f, 76f));
            coinsLabelText.alignment = TextAlignmentOptions.MidlineLeft;

            coinsInputField = CreateIntegerInput(centerCol.transform, "MyCoinsInput", "0",
                new Vector2(0.45f, 0f), new Vector2(1f, 0f), new Vector2(4f, 44f), new Vector2(-12f, 78f));
            coinsInputField.onValueChanged.AddListener(OnCoinsInputChanged);
            coinsInputField.onEndEdit.AddListener(OnCoinsInputEndEdit);

            myLockBadgeText = CreateText(centerCol.transform, "MyLockBadge", GameLocalization.Get("Trade My Editing"), 13f, FontStyles.Bold,
                new Color(0x94 / 255f, 0xA3 / 255f, 0xB8 / 255f, 1f),
                new Vector2(0f, 0f), new Vector2(1f, 0f), new Vector2(12f, 10f), new Vector2(-12f, 38f));
            myLockBadgeText.alignment = TextAlignmentOptions.MidlineLeft;

            // Right Column: Partner Offer
            GameObject rightCol = CreateColumnCard(columnsRow.transform, "RightPartnerOfferCol", GameLocalization.Get("Partner Offer"));
            partnerColumnHeaderText = rightCol.transform.Find("ColHeader")?.GetComponent<TextMeshProUGUI>();
            partnerOfferListContent = CreateScrollContent(rightCol.transform, 82f, -42f);

            partnerCoinsBadgeText = CreateText(rightCol.transform, "PartnerCoinsBadge", GameLocalization.Format("Offered KC Label", "0 KC"), 14.5f, FontStyles.Bold,
                new Color(0xFB / 255f, 0xBF / 255f, 0x24 / 255f, 1f),
                new Vector2(0f, 0f), new Vector2(1f, 0f), new Vector2(12f, 42f), new Vector2(-12f, 74f));
            partnerCoinsBadgeText.alignment = TextAlignmentOptions.MidlineLeft;

            partnerLockBadgeText = CreateText(rightCol.transform, "PartnerLockBadge", GameLocalization.Get("Trade Partner Choosing"), 13f, FontStyles.Bold,
                new Color(0x94 / 255f, 0xA3 / 255f, 0xB8 / 255f, 1f),
                new Vector2(0f, 0f), new Vector2(1f, 0f), new Vector2(12f, 10f), new Vector2(-12f, 38f));
            partnerLockBadgeText.alignment = TextAlignmentOptions.MidlineLeft;

            // Bottom Action Bar
            GameObject bottomBar = new GameObject("BottomBar", typeof(RectTransform));
            bottomBar.transform.SetParent(modalPanel.transform, false);
            RectTransform bbRt = bottomBar.GetComponent<RectTransform>();
            bbRt.anchorMin = new Vector2(0f, 0f);
            bbRt.anchorMax = new Vector2(1f, 0f);
            bbRt.offsetMin = new Vector2(18f, 14f);
            bbRt.offsetMax = new Vector2(-18f, 62f);

            lockButton = CreateStyledButton(bottomBar.transform, "LockButton", GameLocalization.Get("Trade Lock"), KaplaoButtonVariant.Primary,
                new Vector2(0f, 0f), new Vector2(0.49f, 1f), Vector2.zero, new Vector2(-6f, 0f), OnLockClicked);
            lockButtonText = lockButton.transform.Find("Text")?.GetComponent<TextMeshProUGUI>();

            confirmButton = CreateStyledButton(bottomBar.transform, "ConfirmButton", GameLocalization.Get("Trade Confirm"), KaplaoButtonVariant.Ghost,
                new Vector2(0.51f, 0f), new Vector2(1f, 1f), new Vector2(6f, 0f), Vector2.zero, OnConfirmClicked);
            confirmButtonText = confirmButton.transform.Find("Text")?.GetComponent<TextMeshProUGUI>();

            modalBackdrop.SetActive(false);
        }

        GameObject CreateColumnCard(Transform parent, string name, string headerTitle)
        {
            GameObject col = new GameObject(name, typeof(RectTransform), typeof(Image), typeof(LayoutElement));
            col.transform.SetParent(parent, false);
            col.GetComponent<LayoutElement>().flexibleWidth = 1f;

            Image img = col.GetComponent<Image>();
            img.sprite = KaplaoUiSprites.RoundedRect(12);
            img.type = Image.Type.Sliced;
            img.color = new Color(0x0B / 255f, 0x11 / 255f, 0x20 / 255f, 0.85f);
            KaplaoUiStyler.EnsureChildBorder(col.transform, 12, 1, new Color(0x2B / 255f, 0x3B / 255f, 0x5C / 255f, 0.7f));

            TextMeshProUGUI hdr = CreateText(col.transform, "ColHeader", headerTitle, 15.5f, FontStyles.Bold,
                new Color(0x38 / 255f, 0xBD / 255f, 0xF8 / 255f, 1f),
                new Vector2(0f, 1f), new Vector2(1f, 1f), new Vector2(12f, -38f), new Vector2(-12f, -8f));
            hdr.alignment = TextAlignmentOptions.MidlineLeft;
            return col;
        }

        Transform CreateScrollContent(Transform colParent, float bottomOffset, float topOffset)
        {
            GameObject svObj = new GameObject("ScrollView", typeof(RectTransform), typeof(Image), typeof(ScrollRect));
            svObj.transform.SetParent(colParent, false);
            RectTransform svRt = svObj.GetComponent<RectTransform>();
            svRt.anchorMin = Vector2.zero;
            svRt.anchorMax = Vector2.one;
            svRt.offsetMin = new Vector2(8f, bottomOffset);
            svRt.offsetMax = new Vector2(-8f, topOffset);
            svObj.GetComponent<Image>().color = new Color(0f, 0f, 0f, 0.16f);

            GameObject vpObj = new GameObject("Viewport", typeof(RectTransform), typeof(Image), typeof(RectMask2D));
            vpObj.transform.SetParent(svObj.transform, false);
            RectTransform vpRt = vpObj.GetComponent<RectTransform>();
            vpRt.anchorMin = Vector2.zero;
            vpRt.anchorMax = Vector2.one;
            vpRt.offsetMin = Vector2.zero;
            vpRt.offsetMax = Vector2.zero;
            Image vpImg = vpObj.GetComponent<Image>();
            vpImg.color = Color.clear;
            vpImg.raycastTarget = false;

            GameObject contentObj = new GameObject("Content", typeof(RectTransform), typeof(VerticalLayoutGroup), typeof(ContentSizeFitter));
            contentObj.transform.SetParent(vpObj.transform, false);
            RectTransform cRt = contentObj.GetComponent<RectTransform>();
            cRt.anchorMin = new Vector2(0f, 1f);
            cRt.anchorMax = new Vector2(1f, 1f);
            cRt.pivot = new Vector2(0.5f, 1f);
            cRt.offsetMin = Vector2.zero;
            cRt.offsetMax = Vector2.zero;

            VerticalLayoutGroup vlg = contentObj.GetComponent<VerticalLayoutGroup>();
            vlg.spacing = 6f;
            vlg.padding = new RectOffset(4, 4, 4, 4);
            vlg.childControlWidth = true;
            vlg.childControlHeight = false;
            vlg.childForceExpandWidth = true;
            vlg.childForceExpandHeight = false;

            ContentSizeFitter csf = contentObj.GetComponent<ContentSizeFitter>();
            csf.verticalFit = ContentSizeFitter.FitMode.PreferredSize;
            csf.horizontalFit = ContentSizeFitter.FitMode.Unconstrained;

            ScrollRect sr = svObj.GetComponent<ScrollRect>();
            sr.viewport = vpRt;
            sr.content = cRt;
            sr.horizontal = false;
            sr.vertical = true;
            sr.scrollSensitivity = 14f;

            return contentObj.transform;
        }

        void CreateItemRow(
            Transform parent,
            List<GameObject> tracker,
            KaplaoTradeItemSnapshot item,
            string badgeActionText,
            bool highlighted,
            bool interactable,
            Action onClick)
        {
            if (parent == null)
                return;

            Color rarityCol = GetRarityColor(item.rarity);
            GameObject row = new GameObject("TradeItemRow", typeof(RectTransform), typeof(Image), typeof(LayoutElement), typeof(Button));
            row.transform.SetParent(parent, false);
            tracker.Add(row);

            LayoutElement le = row.GetComponent<LayoutElement>();
            le.minHeight = 48f;
            le.preferredHeight = 48f;
            le.flexibleWidth = 1f;

            Image bg = row.GetComponent<Image>();
            bg.sprite = KaplaoUiSprites.RoundedRect(8);
            bg.type = Image.Type.Sliced;
            bg.color = highlighted
                ? new Color(0x1D / 255f, 0x3A / 255f, 0x5F / 255f, 0.96f)
                : new Color(0x17 / 255f, 0x20 / 255f, 0x36 / 255f, 0.94f);
            KaplaoUiStyler.EnsureChildBorder(row.transform, 8, 1, new Color(rarityCol.r, rarityCol.g, rarityCol.b, highlighted ? 0.95f : 0.5f));

            string typeTag = string.Equals(item.itemType, "skin", StringComparison.OrdinalIgnoreCase)
                ? GameLocalization.Get("Skin Short")
                : GameLocalization.Get("Preset Short");
            TextMeshProUGUI nameTmp = CreateText(
                row.transform,
                "Name",
                $"{item.displayName} ({typeTag})",
                13f,
                FontStyles.Bold,
                Color.white,
                new Vector2(0f, 0.42f),
                new Vector2(1f, 1f),
                new Vector2(10f, 0f),
                new Vector2(string.IsNullOrEmpty(badgeActionText) ? -10f : -84f, -4f));
            nameTmp.alignment = TextAlignmentOptions.MidlineLeft;
            nameTmp.textWrappingMode = TextWrappingModes.NoWrap;
            nameTmp.overflowMode = TextOverflowModes.Ellipsis;

            TextMeshProUGUI rarityTmp = CreateText(
                row.transform,
                "Rarity",
                LocalizeRarity(item.rarity),
                10.5f,
                FontStyles.Bold,
                rarityCol,
                new Vector2(0f, 0f),
                new Vector2(1f, 0.45f),
                new Vector2(10f, 4f),
                new Vector2(string.IsNullOrEmpty(badgeActionText) ? -10f : -84f, 0f));
            rarityTmp.alignment = TextAlignmentOptions.MidlineLeft;

            if (!string.IsNullOrEmpty(badgeActionText))
            {
                TextMeshProUGUI actTmp = CreateText(
                    row.transform,
                    "ActionTag",
                    badgeActionText,
                    11.5f,
                    FontStyles.Bold,
                    highlighted ? new Color(0x34 / 255f, 0xD3 / 255f, 0x99 / 255f, 1f) : new Color(0x38 / 255f, 0xBD / 255f, 0xF8 / 255f, 1f),
                    new Vector2(1f, 0f),
                    new Vector2(1f, 1f),
                    new Vector2(-82f, 0f),
                    new Vector2(-8f, 0f));
                actTmp.alignment = TextAlignmentOptions.MidlineRight;
            }

            Button btn = row.GetComponent<Button>();
            btn.interactable = interactable && onClick != null;
            if (onClick != null)
                btn.onClick.AddListener(() => onClick());
        }

        void CreateListInfoRow(Transform parent, List<GameObject> tracker, string text)
        {
            if (parent == null)
                return;

            GameObject row = new GameObject("InfoRow", typeof(RectTransform), typeof(LayoutElement));
            row.transform.SetParent(parent, false);
            tracker.Add(row);

            LayoutElement le = row.GetComponent<LayoutElement>();
            le.minHeight = 36f;
            le.preferredHeight = 36f;

            TextMeshProUGUI tmp = CreateText(row.transform, "Text", text, 13f, FontStyles.Italic,
                new Color(0x94 / 255f, 0xA3 / 255f, 0xB8 / 255f, 1f),
                Vector2.zero, Vector2.one, new Vector2(8f, 0f), new Vector2(-8f, 0f));
            tmp.alignment = TextAlignmentOptions.Center;
        }

        static void ClearRows(List<GameObject> list)
        {
            for (int i = 0; i < list.Count; i++)
            {
                if (list[i] != null)
                    Destroy(list[i]);
            }
            list.Clear();
        }

        TMP_InputField CreateIntegerInput(
            Transform parent,
            string name,
            string placeholder,
            Vector2 anchorMin,
            Vector2 anchorMax,
            Vector2 offsetMin,
            Vector2 offsetMax)
        {
            GameObject inputObj = new GameObject(name, typeof(RectTransform), typeof(Image), typeof(TMP_InputField));
            inputObj.transform.SetParent(parent, false);
            RectTransform rt = inputObj.GetComponent<RectTransform>();
            rt.anchorMin = anchorMin;
            rt.anchorMax = anchorMax;
            rt.offsetMin = offsetMin;
            rt.offsetMax = offsetMax;

            GameObject textArea = new GameObject("Text Area", typeof(RectTransform), typeof(RectMask2D));
            textArea.transform.SetParent(inputObj.transform, false);
            RectTransform taRt = textArea.GetComponent<RectTransform>();
            taRt.anchorMin = Vector2.zero;
            taRt.anchorMax = Vector2.one;
            taRt.offsetMin = new Vector2(8f, 2f);
            taRt.offsetMax = new Vector2(-8f, -2f);

            TextMeshProUGUI ph = CreateText(textArea.transform, "Placeholder", placeholder, 14f, FontStyles.Italic,
                new Color(0x64 / 255f, 0x74 / 255f, 0x8B / 255f, 1f),
                Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            ph.alignment = TextAlignmentOptions.MidlineLeft;

            TextMeshProUGUI txt = CreateText(textArea.transform, "Text", "0", 14.5f, FontStyles.Bold,
                Color.white, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            txt.alignment = TextAlignmentOptions.MidlineLeft;

            TMP_InputField input = inputObj.GetComponent<TMP_InputField>();
            input.textViewport = taRt;
            input.textComponent = txt;
            input.placeholder = ph;
            input.contentType = TMP_InputField.ContentType.IntegerNumber;
            input.characterLimit = 8;
            KaplaoUiStyler.StyleInputField(input, forceReplaceSprite: true);
            return input;
        }

        Button CreateStyledButton(
            Transform parent,
            string name,
            string label,
            KaplaoButtonVariant variant,
            Vector2 anchorMin,
            Vector2 anchorMax,
            Vector2 offsetMin,
            Vector2 offsetMax,
            Action onClick)
        {
            GameObject btnObj = new GameObject(name, typeof(RectTransform), typeof(Image), typeof(Button));
            btnObj.transform.SetParent(parent, false);
            RectTransform rt = btnObj.GetComponent<RectTransform>();
            rt.anchorMin = anchorMin;
            rt.anchorMax = anchorMax;
            rt.offsetMin = offsetMin;
            rt.offsetMax = offsetMax;

            TextMeshProUGUI lbl = CreateText(btnObj.transform, "Text", label, 14f, FontStyles.Bold,
                Color.white, Vector2.zero, Vector2.one, new Vector2(6f, 0f), new Vector2(-6f, 0f));
            lbl.alignment = TextAlignmentOptions.Center;

            Button btn = btnObj.GetComponent<Button>();
            KaplaoUiStyler.StyleButton(btn, variant, forceReplaceSprite: true);
            if (onClick != null)
                btn.onClick.AddListener(() => onClick());
            return btn;
        }

        TextMeshProUGUI CreateText(
            Transform parent,
            string name,
            string text,
            float fontSize,
            FontStyles style,
            Color color,
            Vector2 anchorMin,
            Vector2 anchorMax,
            Vector2 offsetMin,
            Vector2 offsetMax)
        {
            GameObject go = new GameObject(name, typeof(RectTransform), typeof(TextMeshProUGUI));
            go.transform.SetParent(parent, false);
            RectTransform rt = go.GetComponent<RectTransform>();
            rt.anchorMin = anchorMin;
            rt.anchorMax = anchorMax;
            rt.offsetMin = offsetMin;
            rt.offsetMax = offsetMax;

            TextMeshProUGUI tmp = go.GetComponent<TextMeshProUGUI>();
            TMP_FontAsset font = ResolveCyrillicFont();
            if (font != null)
                tmp.font = font;
            tmp.text = text;
            tmp.fontSize = fontSize;
            tmp.fontStyle = style;
            tmp.color = color;
            tmp.raycastTarget = false;
            return tmp;
        }

        TMP_FontAsset ResolveCyrillicFont()
        {
            if (cachedCyrillicFont != null)
                return cachedCyrillicFont;

            Canvas c = hostCanvas != null ? hostCanvas : FindGameplayCanvas();
            if (c != null)
            {
                TextMeshProUGUI[] tmps = c.GetComponentsInChildren<TextMeshProUGUI>(true);
                for (int i = 0; i < tmps.Length; i++)
                {
                    if (tmps[i] != null && tmps[i].font != null)
                    {
                        cachedCyrillicFont = tmps[i].font;
                        return cachedCyrillicFont;
                    }
                }
            }

            return TMP_Settings.defaultFontAsset;
        }

        static string LocalizeRarity(string rarity)
        {
            switch ((rarity ?? string.Empty).Trim().ToLowerInvariant())
            {
                case "rare":
                    return GameLocalization.Get("Rarity Rare");
                case "epic":
                    return GameLocalization.Get("Rarity Epic");
                case "legendary":
                    return GameLocalization.Get("Rarity Legendary");
                case "mythic":
                    return GameLocalization.Get("Rarity Mythic");
                default:
                    return GameLocalization.Get("Rarity Common");
            }
        }

        static Color GetRarityColor(string rarity)
        {
            switch ((rarity ?? string.Empty).Trim().ToLowerInvariant())
            {
                case "rare":
                    return new Color(0x38 / 255f, 0xBD / 255f, 0xF8 / 255f, 1f);
                case "epic":
                    return new Color(0xA8 / 255f, 0x55 / 255f, 0xF7 / 255f, 1f);
                case "legendary":
                    return new Color(0xF5 / 255f, 0x9E / 255f, 0x0B / 255f, 1f);
                case "mythic":
                    return new Color(0xEF / 255f, 0x44 / 255f, 0x44 / 255f, 1f);
                default:
                    return new Color(0x94 / 255f, 0xA3 / 255f, 0xB8 / 255f, 1f);
            }
        }
    }
}
