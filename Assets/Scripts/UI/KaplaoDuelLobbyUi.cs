using System;
using System.Collections;
using System.Globalization;
using KaplaoGames.Client;
using KaplaoGames.Network;
using KaplaoGames.Shared;
using KaplaoGames.UI.Animation;
using KaplaoGames.UI.Theme;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace KaplaoGames.UI
{
    public sealed class KaplaoDuelLobbyUi : MonoBehaviour
    {
        [Header("MainMenu Wiring")]
        [SerializeField] Button duelsButton;
        [SerializeField] GameObject panelRoot;

        bool isOpen;
        bool isLoadingProfile;
        bool isSearching;
        bool isConnecting;
        float searchElapsedSec;
        float pollTimerSec;
        const float PollIntervalSec = 2.0f;

        KaplaoDuelProfileResponse latestProfile;
        KaplaoDuelQueueResponse latestQueue;

        // UI references (built on demand)
        TMP_FontAsset sharedFont;
        TextMeshProUGUI titleText;
        Image hostTagBg;
        TextMeshProUGUI hostTagText;
        Button refreshButton;
        TextMeshProUGUI refreshButtonText;
        Button closeButton;

        GameObject guestNoticeRoot;
        TextMeshProUGUI guestNoticeText;
        Button guestSignInButton;
        TextMeshProUGUI guestSignInButtonText;

        GameObject contentRoot;
        TextMeshProUGUI matchesTitleText;
        TextMeshProUGUI matchesValueText;
        TextMeshProUGUI wlTitleText;
        TextMeshProUGUI wlValueText;
        TextMeshProUGUI winrateTitleText;
        TextMeshProUGUI winrateValueText;
        TextMeshProUGUI streakTitleText;
        TextMeshProUGUI streakValueText;

        Button findDuelButton;
        TextMeshProUGUI findDuelButtonText;
        Button cancelSearchButton;
        TextMeshProUGUI cancelSearchButtonText;
        TextMeshProUGUI queueStatusText;
        TextMeshProUGUI queueSubText;

        TextMeshProUGUI recentHeaderText;
        Transform recentListContent;
        TextMeshProUGUI emptyRecentText;

        void Awake()
        {
            if (duelsButton != null)
                duelsButton.onClick.AddListener(OpenPanel);

            if (panelRoot != null)
                panelRoot.SetActive(false);

            LanguagePreference.Changed += OnLanguageChanged;
        }

        void OnDestroy()
        {
            LanguagePreference.Changed -= OnLanguageChanged;
        }

        void OnApplicationQuit()
        {
            if (isSearching && PlayerSession.IsLoggedIn)
                KaplaoDuelService.SendQueueAction("leave", null, null);
        }

        int lastDisplayedSearchSec = -1;
        void Update()
        {
            if (!isOpen || !isSearching || isConnecting)
                return;

            searchElapsedSec += Time.unscaledDeltaTime;
            pollTimerSec += Time.unscaledDeltaTime;
            int secInt = Mathf.FloorToInt(searchElapsedSec);
            if (secInt != lastDisplayedSearchSec)
            {
                lastDisplayedSearchSec = secInt;
                UpdateQueueUi();
            }

            if (pollTimerSec >= PollIntervalSec)
            {
                pollTimerSec = 0f;
                PollQueue();
            }
        }

        public void SetDuelsButton(Button btn)
        {
            if (duelsButton == btn)
                return;
            if (duelsButton != null)
                duelsButton.onClick.RemoveListener(OpenPanel);
            duelsButton = btn;
            if (duelsButton != null)
                duelsButton.onClick.AddListener(OpenPanel);
        }

        public void OpenPanel()
        {
            EnsureBuilt();
            isOpen = true;
            if (panelRoot != null)
            {
                panelRoot.transform.SetAsLastSibling();
                KaplaoUiAnimator.ShowPanel(panelRoot, PanelAnimStyle.PopScale, 0.14f);
            }

            ApplyLocalizedTexts();
            RefreshProfile();
        }

        public void ClosePanel()
        {
            if (isSearching && PlayerSession.IsLoggedIn)
            {
                isSearching = false;
                KaplaoDuelService.SendQueueAction("leave", null, null);
            }

            isOpen = false;
            if (panelRoot != null)
                KaplaoUiAnimator.HidePanel(panelRoot, PanelAnimStyle.Fade, 0.12f);
        }

        void OnLanguageChanged()
        {
            if (!isOpen)
                return;
            ApplyLocalizedTexts();
            RenderProfile();
            UpdateQueueUi();
        }

        void RefreshProfile()
        {
            if (!PlayerSession.IsLoggedIn)
            {
                RenderGuestState();
                return;
            }

            if (guestNoticeRoot != null) guestNoticeRoot.SetActive(false);
            if (contentRoot != null) contentRoot.SetActive(true);

            isLoadingProfile = true;
            UpdateQueueUi();

            KaplaoDuelService.FetchProfile(
                resp =>
                {
                    isLoadingProfile = false;
                    latestProfile = resp;
                    RenderProfile();
                    UpdateQueueUi();
                },
                err =>
                {
                    isLoadingProfile = false;
                    if (queueSubText != null)
                        queueSubText.text = err;
                    UpdateQueueUi();
                });
        }

        void OnFindDuelClicked()
        {
            if (!PlayerSession.IsLoggedIn || isSearching || isConnecting)
                return;

            isSearching = true;
            searchElapsedSec = 0f;
            pollTimerSec = 0f;
            latestQueue = null;
            UpdateQueueUi();

            KaplaoDuelService.SendQueueAction("join", OnQueueResponse, err =>
            {
                isSearching = false;
                if (queueSubText != null)
                    queueSubText.text = err;
                UpdateQueueUi();
            });
        }

        void OnCancelSearchClicked()
        {
            if (!isSearching)
                return;

            isSearching = false;
            latestQueue = null;
            UpdateQueueUi();

            if (PlayerSession.IsLoggedIn)
                KaplaoDuelService.SendQueueAction("leave", null, null);
        }

        void PollQueue()
        {
            if (!isSearching || !PlayerSession.IsLoggedIn)
                return;

            KaplaoDuelService.SendQueueAction("poll", OnQueueResponse, err =>
            {
                if (queueSubText != null)
                    queueSubText.text = err;
            });
        }

        void OnQueueResponse(KaplaoDuelQueueResponse resp)
        {
            if (!isSearching || resp == null)
                return;

            latestQueue = resp;

            if (string.Equals(resp.queueStatus, "idle", StringComparison.OrdinalIgnoreCase) &&
                string.Equals(resp.matchStatus, "cancelled", StringComparison.OrdinalIgnoreCase))
            {
                isSearching = false;
                UpdateQueueUi();
                return;
            }

            if (string.Equals(resp.queueStatus, "matched", StringComparison.OrdinalIgnoreCase) &&
                string.Equals(resp.matchStatus, "ready", StringComparison.OrdinalIgnoreCase) &&
                !string.IsNullOrWhiteSpace(resp.hostIp) &&
                resp.hostPort > 0)
            {
                StartDuelClientConnect(resp);
                return;
            }

            UpdateQueueUi();
        }

        void StartDuelClientConnect(KaplaoDuelQueueResponse resp)
        {
            isSearching = false;
            isConnecting = true;
            UpdateQueueUi();

            string opponent = string.IsNullOrWhiteSpace(resp.opponentNickname) ? "Opponent" : resp.opponentNickname;
            string msg = $"Connecting to duel vs {opponent}...";
            if (queueStatusText != null)
                queueStatusText.text = msg;

            var networkManager = KaplaoNetworkManager.Instance;
            if (networkManager == null)
            {
                isConnecting = false;
                if (queueSubText != null)
                    queueSubText.text = "NetworkManager not found.";
                return;
            }

            NetworkTransportConfig.Instance?.ApplyFromSession();
            KaplaoSceneTransition.TransitionTo(msg, () =>
            {
                networkManager.StartDirectClient(resp.hostIp.Trim(), (ushort)resp.hostPort);
            });
        }

        void RenderGuestState()
        {
            if (guestNoticeRoot != null) guestNoticeRoot.SetActive(true);
            if (contentRoot != null) contentRoot.SetActive(false);
            SetHostTag(false);
        }

        void RenderProfile()
        {
            if (latestProfile == null)
                return;

            SetHostTag(latestProfile.hostOnline);

            KaplaoDuelStatsDto s = latestProfile.stats ?? new KaplaoDuelStatsDto();
            if (matchesValueText != null) matchesValueText.text = s.matchesPlayed.ToString();
            if (wlValueText != null) wlValueText.text = $"{s.wins} - {s.losses}";
            if (winrateValueText != null) winrateValueText.text = $"{s.winratePercent:0.#}%";
            if (streakValueText != null) streakValueText.text = s.bestWinStreak.ToString();

            RenderRecentMatches(latestProfile.recentMatches);
        }

        void SetHostTag(bool online)
        {
            if (hostTagBg != null)
                hostTagBg.color = online ? KaplaoUiTheme.TokenAccentSuccess : KaplaoUiTheme.TokenAccentDanger;
            if (hostTagText != null)
            {
                hostTagText.color = online ? KaplaoUiTheme.TokenTextOnAccent : KaplaoUiTheme.TokenTextPrimary;
                hostTagText.text = Loc(online ? "Host Online" : "Host Offline").ToUpperInvariant();
            }
        }

        void UpdateQueueUi()
        {
            bool canPlay = latestProfile != null && latestProfile.hostOnline && latestProfile.activeMapCount > 0;

            if (findDuelButton != null)
            {
                findDuelButton.gameObject.SetActive(!isSearching && !isConnecting);
                findDuelButton.interactable = canPlay && !isLoadingProfile;
            }

            if (cancelSearchButton != null)
                cancelSearchButton.gameObject.SetActive(isSearching && !isConnecting);

            if (queueStatusText != null)
            {
                if (isConnecting)
                {
                    // Kept as connecting message
                }
                else if (isSearching)
                {
                    string statusKey = latestQueue != null && string.Equals(latestQueue.queueStatus, "matched", StringComparison.OrdinalIgnoreCase)
                        ? "Opponent found! Starting server..."
                        : "Searching for opponent...";
                    TimeSpan ts = TimeSpan.FromSeconds(Mathf.Max(0f, searchElapsedSec));
                    queueStatusText.text = $"{Loc(statusKey)}  {ts.Minutes:00}:{ts.Seconds:00}";
                }
                else if (latestProfile != null && !latestProfile.hostOnline)
                {
                    queueStatusText.text = Loc("Duel host is offline");
                }
                else if (latestProfile != null && latestProfile.activeMapCount <= 0)
                {
                    queueStatusText.text = Loc("No active duel maps");
                }
                else
                {
                    queueStatusText.text = Loc("Parkour Duels").ToUpperInvariant();
                }
            }

            if (queueSubText != null)
            {
                if (isSearching && latestQueue != null && latestQueue.searchingCount > 0)
                    queueSubText.text = $"{latestQueue.searchingCount} in queue";
                else if (!isSearching)
                    queueSubText.text = string.Empty;
            }
        }

        void RenderRecentMatches(KaplaoDuelHistoryEntryDto[] matches)
        {
            if (recentListContent == null)
                return;

            for (int i = recentListContent.childCount - 1; i >= 0; i--)
                Destroy(recentListContent.GetChild(i).gameObject);

            bool hasAny = matches != null && matches.Length > 0;
            if (emptyRecentText != null)
                emptyRecentText.gameObject.SetActive(!hasAny);

            if (!hasAny)
                return;

            for (int i = 0; i < matches.Length; i++)
            {
                KaplaoDuelHistoryEntryDto m = matches[i];
                CreateRecentRow(m, i % 2 == 1);
            }
        }

        void CreateRecentRow(KaplaoDuelHistoryEntryDto m, bool alt)
        {
            var rowGo = new GameObject("DuelHistoryRow", typeof(RectTransform), typeof(Image), typeof(LayoutElement));
            rowGo.transform.SetParent(recentListContent, false);

            var le = rowGo.GetComponent<LayoutElement>();
            le.preferredHeight = 40f;
            le.minHeight = 40f;

            var bg = rowGo.GetComponent<Image>();
            bg.sprite = KaplaoUiSprites.Rect(0);
            bg.type = Image.Type.Sliced;
            bg.color = alt ? KaplaoUiTheme.TokenSurfaceRaised : KaplaoUiTheme.TokenSurfacePanel;

            var h = rowGo.AddComponent<HorizontalLayoutGroup>();
            h.padding = new RectOffset(12, 12, 6, 6);
            h.spacing = 12f;
            h.childControlWidth = true;
            h.childControlHeight = true;
            h.childForceExpandWidth = false;
            h.childForceExpandHeight = false;
            h.childAlignment = TextAnchor.MiddleLeft;

            // WIN/LOSS sharp tag
            var tagGo = new GameObject("ResultTag", typeof(RectTransform), typeof(Image), typeof(LayoutElement));
            tagGo.transform.SetParent(rowGo.transform, false);
            var tagLe = tagGo.GetComponent<LayoutElement>();
            tagLe.preferredWidth = 64f;
            tagLe.preferredHeight = 24f;
            var tagImg = tagGo.GetComponent<Image>();
            tagImg.sprite = KaplaoUiSprites.Rect(0);
            tagImg.type = Image.Type.Sliced;
            tagImg.color = m.won ? KaplaoUiTheme.TokenAccentSuccess : KaplaoUiTheme.TokenAccentDanger;
            KaplaoUiStyler.EnsureChildBorder(tagGo.transform, 2, 0, KaplaoUiTheme.TokenInkBorder);

            var tagTxt = CreateText(tagGo.transform, "TagText", m.won ? "WIN" : "LOSS", 12f, FontStyles.Bold,
                m.won ? KaplaoUiTheme.TokenTextOnAccent : KaplaoUiTheme.TokenTextPrimary, TextAlignmentOptions.Center);
            StretchFill(tagTxt.rectTransform);

            // Opponent
            string opp = string.IsNullOrWhiteSpace(m.opponentNickname) ? "Player" : m.opponentNickname;
            var oppTxt = CreateText(rowGo.transform, "Opponent", $"vs {opp}", 14f, FontStyles.Bold, KaplaoUiTheme.TokenTextPrimary, TextAlignmentOptions.Left);
            var oppLe = oppTxt.gameObject.AddComponent<LayoutElement>();
            oppLe.flexibleWidth = 1f;

            // Score
            var scoreTxt = CreateText(rowGo.transform, "Score", $"{m.myScore} : {m.opponentScore}", 14f, FontStyles.Bold, KaplaoUiTheme.TokenAccentPrimary, TextAlignmentOptions.Center);
            var scoreLe = scoreTxt.gameObject.AddComponent<LayoutElement>();
            scoreLe.preferredWidth = 70f;

            // Date
            string dateStr = FormatShortDate(m.createdAt);
            var dateTxt = CreateText(rowGo.transform, "Date", dateStr, 12f, FontStyles.Normal, KaplaoUiTheme.TokenTextMuted, TextAlignmentOptions.Right);
            var dateLe = dateTxt.gameObject.AddComponent<LayoutElement>();
            dateLe.preferredWidth = 110f;
        }

        static string FormatShortDate(string iso)
        {
            if (string.IsNullOrWhiteSpace(iso))
                return string.Empty;
            if (DateTime.TryParse(iso, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal, out DateTime dt))
                return dt.ToLocalTime().ToString("dd.MM HH:mm");
            return iso.Length > 10 ? iso.Substring(0, 10) : iso;
        }

        void ApplyLocalizedTexts()
        {
            if (titleText != null) titleText.text = Loc("Parkour Duels").ToUpperInvariant();
            if (refreshButtonText != null) refreshButtonText.text = Loc("Refresh").ToUpperInvariant();
            if (guestNoticeText != null) guestNoticeText.text = Loc("Duel Guest Notice");
            if (guestSignInButtonText != null) guestSignInButtonText.text = Loc("Shop Sign In").ToUpperInvariant();
            if (matchesTitleText != null) matchesTitleText.text = Loc("Matches").ToUpperInvariant();
            if (wlTitleText != null) wlTitleText.text = $"{Loc("Wins")} / {Loc("Losses")}".ToUpperInvariant();
            if (winrateTitleText != null) winrateTitleText.text = Loc("Winrate").ToUpperInvariant();
            if (streakTitleText != null) streakTitleText.text = Loc("Best Streak").ToUpperInvariant();
            if (findDuelButtonText != null) findDuelButtonText.text = Loc("Find Duel").ToUpperInvariant();
            if (cancelSearchButtonText != null) cancelSearchButtonText.text = Loc("Cancel Search").ToUpperInvariant();
            if (recentHeaderText != null) recentHeaderText.text = Loc("Recent Matches").ToUpperInvariant();
            if (emptyRecentText != null) emptyRecentText.text = Loc("No duel matches yet");
        }

        static string Loc(string key)
        {
            return GameLocalization.Get(key);
        }

        void EnsureBuilt()
        {
            if (panelRoot != null && titleText != null)
                return;

            Canvas canvas = GetComponentInParent<Canvas>();
            if (canvas == null)
                canvas = FindFirstObjectByType<Canvas>();

            if (sharedFont == null && canvas != null)
            {
                var existingTmp = canvas.GetComponentInChildren<TextMeshProUGUI>(true);
                if (existingTmp != null)
                    sharedFont = existingTmp.font;
            }

            if (panelRoot == null)
            {
                panelRoot = new GameObject("DuelLobbyPanel", typeof(RectTransform), typeof(Image), typeof(CanvasGroup));
                panelRoot.transform.SetParent(canvas != null ? canvas.transform : transform, false);
                var rt = panelRoot.GetComponent<RectTransform>();
                rt.anchorMin = new Vector2(0.5f, 0.5f);
                rt.anchorMax = new Vector2(0.5f, 0.5f);
                rt.pivot = new Vector2(0.5f, 0.5f);
                rt.sizeDelta = new Vector2(780f, 580f);
            }

            var panelBg = panelRoot.GetComponent<Image>() ?? panelRoot.AddComponent<Image>();
            panelBg.sprite = KaplaoUiSprites.Rect(4);
            panelBg.type = Image.Type.Sliced;
            panelBg.color = KaplaoUiTheme.TokenSurfacePanel;
            KaplaoUiStyler.EnsureChildBorder(panelRoot.transform, 3, 4, KaplaoUiTheme.TokenInkBorder);
            KaplaoUiStyler.EnsureHardShadow(panelRoot, new Vector2(8f, -8f), KaplaoUiTheme.TokenInkBorder);

            // Header
            var headerGo = new GameObject("Header", typeof(RectTransform), typeof(Image));
            headerGo.transform.SetParent(panelRoot.transform, false);
            var hRt = headerGo.GetComponent<RectTransform>();
            hRt.anchorMin = new Vector2(0f, 1f);
            hRt.anchorMax = new Vector2(1f, 1f);
            hRt.pivot = new Vector2(0.5f, 1f);
            hRt.anchoredPosition = Vector2.zero;
            hRt.sizeDelta = new Vector2(0f, 60f);
            var hImg = headerGo.GetComponent<Image>();
            hImg.sprite = KaplaoUiSprites.Rect(0);
            hImg.type = Image.Type.Sliced;
            hImg.color = KaplaoUiTheme.TokenBgVoid;
            KaplaoUiStyler.EnsureChildBorder(headerGo.transform, 2, 0, KaplaoUiTheme.TokenInkBorder);

            titleText = CreateText(headerGo.transform, "Title", "PARKOUR DUELS", 24f, FontStyles.Bold, KaplaoUiTheme.TokenTextPrimary, TextAlignmentOptions.Left);
            titleText.rectTransform.anchorMin = new Vector2(0f, 0f);
            titleText.rectTransform.anchorMax = new Vector2(0.5f, 1f);
            titleText.rectTransform.offsetMin = new Vector2(20f, 0f);
            titleText.rectTransform.offsetMax = new Vector2(0f, 0f);

            // Host tag
            var hostGo = new GameObject("HostTag", typeof(RectTransform), typeof(Image));
            hostGo.transform.SetParent(headerGo.transform, false);
            var hostRt = hostGo.GetComponent<RectTransform>();
            hostRt.anchorMin = new Vector2(1f, 0.5f);
            hostRt.anchorMax = new Vector2(1f, 0.5f);
            hostRt.pivot = new Vector2(1f, 0.5f);
            hostRt.anchoredPosition = new Vector2(-180f, 0f);
            hostRt.sizeDelta = new Vector2(140f, 28f);
            hostTagBg = hostGo.GetComponent<Image>();
            hostTagBg.sprite = KaplaoUiSprites.Rect(0);
            hostTagBg.type = Image.Type.Sliced;
            hostTagBg.color = KaplaoUiTheme.TokenAccentDanger;
            KaplaoUiStyler.EnsureChildBorder(hostGo.transform, 2, 0, KaplaoUiTheme.TokenInkBorder);
            hostTagText = CreateText(hostGo.transform, "HostTagText", "HOST OFFLINE", 12f, FontStyles.Bold, KaplaoUiTheme.TokenTextPrimary, TextAlignmentOptions.Center);
            StretchFill(hostTagText.rectTransform);

            refreshButton = CreateStyledButton(headerGo.transform, "RefreshButton", "REFRESH", new Vector2(-64f, 0f), new Vector2(104f, 36f),
                KaplaoUiTheme.TokenAccentSecondary, KaplaoUiTheme.TokenSurfaceRaised, KaplaoUiTheme.TokenTextPrimary, out refreshButtonText);
            AnchorRight(refreshButton.GetComponent<RectTransform>(), new Vector2(-64f, 0f), new Vector2(104f, 36f));
            refreshButton.onClick.AddListener(RefreshProfile);

            closeButton = CreateStyledButton(headerGo.transform, "CloseButton", "X", new Vector2(-16f, 0f), new Vector2(36f, 36f),
                KaplaoUiTheme.TokenAccentSecondary, KaplaoUiTheme.TokenAccentDanger, KaplaoUiTheme.TokenTextPrimary, out _);
            AnchorRight(closeButton.GetComponent<RectTransform>(), new Vector2(-16f, 0f), new Vector2(36f, 36f));
            closeButton.onClick.AddListener(ClosePanel);

            // Guest notice
            guestNoticeRoot = new GameObject("GuestNoticePanel", typeof(RectTransform));
            guestNoticeRoot.transform.SetParent(panelRoot.transform, false);
            var gRt = guestNoticeRoot.GetComponent<RectTransform>();
            gRt.anchorMin = Vector2.zero;
            gRt.anchorMax = Vector2.one;
            gRt.offsetMin = new Vector2(24f, 24f);
            gRt.offsetMax = new Vector2(-24f, -80f);

            guestNoticeText = CreateText(guestNoticeRoot.transform, "GuestMessage", "Sign in to play Parkour Duels", 16f, FontStyles.Bold, KaplaoUiTheme.TokenTextPrimary, TextAlignmentOptions.Center);
            guestNoticeText.rectTransform.anchoredPosition = new Vector2(0f, 32f);
            guestNoticeText.rectTransform.sizeDelta = new Vector2(560f, 60f);

            guestSignInButton = CreateStyledButton(guestNoticeRoot.transform, "SignInButton", "SIGN IN", new Vector2(0f, -36f), new Vector2(200f, 44f),
                KaplaoUiTheme.TokenAccentPrimary, KaplaoUiTheme.TokenAccentPrimaryHover, KaplaoUiTheme.TokenTextOnAccent, out guestSignInButtonText);
            guestSignInButton.onClick.AddListener(() =>
            {
                ClosePanel();
                var mainMenu = FindFirstObjectByType<MainMenuUI>();
                if (mainMenu != null)
                    mainMenu.ShowSettingsPanel();
            });
            guestNoticeRoot.SetActive(false);

            // Content Root
            contentRoot = new GameObject("ContentRoot", typeof(RectTransform));
            contentRoot.transform.SetParent(panelRoot.transform, false);
            var cRt = contentRoot.GetComponent<RectTransform>();
            cRt.anchorMin = Vector2.zero;
            cRt.anchorMax = Vector2.one;
            cRt.offsetMin = new Vector2(24f, 20f);
            cRt.offsetMax = new Vector2(-24f, -76f);

            // Stats Strip
            var statsStrip = new GameObject("StatsStrip", typeof(RectTransform), typeof(Image), typeof(HorizontalLayoutGroup));
            statsStrip.transform.SetParent(contentRoot.transform, false);
            var sRt = statsStrip.GetComponent<RectTransform>();
            sRt.anchorMin = new Vector2(0f, 1f);
            sRt.anchorMax = new Vector2(1f, 1f);
            sRt.pivot = new Vector2(0.5f, 1f);
            sRt.anchoredPosition = Vector2.zero;
            sRt.sizeDelta = new Vector2(0f, 76f);
            var sImg = statsStrip.GetComponent<Image>();
            sImg.sprite = KaplaoUiSprites.Rect(0);
            sImg.type = Image.Type.Sliced;
            sImg.color = KaplaoUiTheme.TokenBgVoid;
            KaplaoUiStyler.EnsureChildBorder(statsStrip.transform, 2, 0, KaplaoUiTheme.TokenInkDivider);

            var sLayout = statsStrip.GetComponent<HorizontalLayoutGroup>();
            sLayout.childControlWidth = true;
            sLayout.childControlHeight = true;
            sLayout.childForceExpandWidth = true;
            sLayout.childForceExpandHeight = true;

            CreateStatBlock(statsStrip.transform, "MATCHES", "0", KaplaoUiTheme.TokenTextPrimary, out matchesTitleText, out matchesValueText);
            CreateDivider(statsStrip.transform);
            CreateStatBlock(statsStrip.transform, "WINS / LOSSES", "0 - 0", KaplaoUiTheme.TokenTextPrimary, out wlTitleText, out wlValueText);
            CreateDivider(statsStrip.transform);
            CreateStatBlock(statsStrip.transform, "WINRATE", "0%", KaplaoUiTheme.TokenAccentPrimary, out winrateTitleText, out winrateValueText);
            CreateDivider(statsStrip.transform);
            CreateStatBlock(statsStrip.transform, "BEST STREAK", "0", KaplaoUiTheme.TokenTextPrimary, out streakTitleText, out streakValueText);

            // Action Bar
            var actionBar = new GameObject("ActionBar", typeof(RectTransform), typeof(Image));
            actionBar.transform.SetParent(contentRoot.transform, false);
            var aRt = actionBar.GetComponent<RectTransform>();
            aRt.anchorMin = new Vector2(0f, 1f);
            aRt.anchorMax = new Vector2(1f, 1f);
            aRt.pivot = new Vector2(0.5f, 1f);
            aRt.anchoredPosition = new Vector2(0f, -92f);
            aRt.sizeDelta = new Vector2(0f, 76f);
            var aImg = actionBar.GetComponent<Image>();
            aImg.sprite = KaplaoUiSprites.Rect(0);
            aImg.type = Image.Type.Sliced;
            aImg.color = KaplaoUiTheme.TokenSurfaceRaised;
            KaplaoUiStyler.EnsureChildBorder(actionBar.transform, 2, 0, KaplaoUiTheme.TokenInkDivider);

            queueStatusText = CreateText(actionBar.transform, "QueueStatus", "PARKOUR DUELS", 16f, FontStyles.Bold, KaplaoUiTheme.TokenTextPrimary, TextAlignmentOptions.Left);
            queueStatusText.rectTransform.anchorMin = new Vector2(0f, 0.5f);
            queueStatusText.rectTransform.anchorMax = new Vector2(0.62f, 1f);
            queueStatusText.rectTransform.offsetMin = new Vector2(16f, 0f);
            queueStatusText.rectTransform.offsetMax = new Vector2(0f, -6f);

            queueSubText = CreateText(actionBar.transform, "QueueSub", string.Empty, 12f, FontStyles.Normal, KaplaoUiTheme.TokenTextMuted, TextAlignmentOptions.Left);
            queueSubText.rectTransform.anchorMin = new Vector2(0f, 0f);
            queueSubText.rectTransform.anchorMax = new Vector2(0.62f, 0.5f);
            queueSubText.rectTransform.offsetMin = new Vector2(16f, 6f);
            queueSubText.rectTransform.offsetMax = new Vector2(0f, 0f);

            findDuelButton = CreateStyledButton(actionBar.transform, "FindDuelButton", "FIND DUEL", Vector2.zero, new Vector2(210f, 44f),
                KaplaoUiTheme.TokenAccentPrimary, KaplaoUiTheme.TokenAccentPrimaryHover, KaplaoUiTheme.TokenTextOnAccent, out findDuelButtonText);
            AnchorRight(findDuelButton.GetComponent<RectTransform>(), new Vector2(-16f, 0f), new Vector2(210f, 44f));
            findDuelButton.onClick.AddListener(OnFindDuelClicked);

            cancelSearchButton = CreateStyledButton(actionBar.transform, "CancelSearchButton", "CANCEL SEARCH", Vector2.zero, new Vector2(210f, 44f),
                KaplaoUiTheme.TokenAccentDanger, KaplaoUiTheme.TokenAccentDanger, KaplaoUiTheme.TokenTextPrimary, out cancelSearchButtonText);
            AnchorRight(cancelSearchButton.GetComponent<RectTransform>(), new Vector2(-16f, 0f), new Vector2(210f, 44f));
            cancelSearchButton.onClick.AddListener(OnCancelSearchClicked);
            cancelSearchButton.gameObject.SetActive(false);

            // Recent Matches Header
            recentHeaderText = CreateText(contentRoot.transform, "RecentHeader", "RECENT MATCHES", 14f, FontStyles.Bold, KaplaoUiTheme.TokenTextMuted, TextAlignmentOptions.Left);
            recentHeaderText.rectTransform.anchorMin = new Vector2(0f, 1f);
            recentHeaderText.rectTransform.anchorMax = new Vector2(1f, 1f);
            recentHeaderText.rectTransform.pivot = new Vector2(0.5f, 1f);
            recentHeaderText.rectTransform.anchoredPosition = new Vector2(0f, -184f);
            recentHeaderText.rectTransform.sizeDelta = new Vector2(0f, 24f);

            // ScrollView with RectMask2D
            var scrollGo = new GameObject("RecentScrollView", typeof(RectTransform), typeof(Image), typeof(ScrollRect));
            scrollGo.transform.SetParent(contentRoot.transform, false);
            var scRt = scrollGo.GetComponent<RectTransform>();
            scRt.anchorMin = new Vector2(0f, 0f);
            scRt.anchorMax = new Vector2(1f, 1f);
            scRt.offsetMin = new Vector2(0f, 0f);
            scRt.offsetMax = new Vector2(0f, -214f);
            var scImg = scrollGo.GetComponent<Image>();
            scImg.sprite = KaplaoUiSprites.Rect(0);
            scImg.type = Image.Type.Sliced;
            scImg.color = KaplaoUiTheme.TokenBgVoid;
            KaplaoUiStyler.EnsureChildBorder(scrollGo.transform, 2, 0, KaplaoUiTheme.TokenInkDivider);

            var viewport = new GameObject("Viewport", typeof(RectTransform), typeof(RectMask2D));
            viewport.transform.SetParent(scrollGo.transform, false);
            StretchFill(viewport.GetComponent<RectTransform>());

            var content = new GameObject("Content", typeof(RectTransform), typeof(VerticalLayoutGroup), typeof(ContentSizeFitter));
            content.transform.SetParent(viewport.transform, false);
            var ctRt = content.GetComponent<RectTransform>();
            ctRt.anchorMin = new Vector2(0f, 1f);
            ctRt.anchorMax = new Vector2(1f, 1f);
            ctRt.pivot = new Vector2(0.5f, 1f);
            ctRt.sizeDelta = Vector2.zero;

            var vlg = content.GetComponent<VerticalLayoutGroup>();
            vlg.spacing = 2f;
            vlg.padding = new RectOffset(4, 4, 4, 4);
            vlg.childControlWidth = true;
            vlg.childControlHeight = false;
            vlg.childForceExpandWidth = true;
            vlg.childForceExpandHeight = false;

            var csf = content.GetComponent<ContentSizeFitter>();
            csf.verticalFit = ContentSizeFitter.FitMode.PreferredSize;

            var sr = scrollGo.GetComponent<ScrollRect>();
            sr.viewport = viewport.GetComponent<RectTransform>();
            sr.content = ctRt;
            sr.horizontal = false;
            sr.vertical = true;
            sr.scrollSensitivity = 28f;

            recentListContent = content.transform;

            emptyRecentText = CreateText(scrollGo.transform, "EmptyRecent", "No duel matches yet", 14f, FontStyles.Normal, KaplaoUiTheme.TokenTextMuted, TextAlignmentOptions.Center);
            StretchFill(emptyRecentText.rectTransform);
        }

        void CreateStatBlock(Transform parent, string title, string value, Color valueColor, out TextMeshProUGUI titleOut, out TextMeshProUGUI valueOut)
        {
            var go = new GameObject("Stat_" + title, typeof(RectTransform), typeof(VerticalLayoutGroup));
            go.transform.SetParent(parent, false);
            var v = go.GetComponent<VerticalLayoutGroup>();
            v.padding = new RectOffset(8, 8, 10, 10);
            v.spacing = 4f;
            v.childAlignment = TextAnchor.MiddleCenter;
            v.childControlWidth = true;
            v.childControlHeight = true;

            titleOut = CreateText(go.transform, "Label", title, 12f, FontStyles.Bold, KaplaoUiTheme.TokenTextMuted, TextAlignmentOptions.Center);
            valueOut = CreateText(go.transform, "Value", value, 20f, FontStyles.Bold, valueColor, TextAlignmentOptions.Center);
        }

        static void CreateDivider(Transform parent)
        {
            var div = new GameObject("Divider", typeof(RectTransform), typeof(Image), typeof(LayoutElement));
            div.transform.SetParent(parent, false);
            div.GetComponent<Image>().color = KaplaoUiTheme.TokenInkDivider;
            var le = div.GetComponent<LayoutElement>();
            le.preferredWidth = 2f;
            le.minWidth = 2f;
            le.flexibleWidth = 0f;
        }

        Button CreateStyledButton(Transform parent, string name, string label, Vector2 anchoredPos, Vector2 size,
            Color bgNormal, Color bgHover, Color textColor, out TextMeshProUGUI labelOut)
        {
            var go = new GameObject(name, typeof(RectTransform), typeof(Image), typeof(Button));
            go.transform.SetParent(parent, false);
            var rt = go.GetComponent<RectTransform>();
            rt.anchoredPosition = anchoredPos;
            rt.sizeDelta = size;

            var img = go.GetComponent<Image>();
            img.sprite = KaplaoUiSprites.Rect(2);
            img.type = Image.Type.Sliced;
            img.color = Color.white;

            KaplaoUiStyler.EnsureChildBorder(go.transform, 2, 2, KaplaoUiTheme.TokenInkBorder);
            KaplaoUiStyler.EnsureHardShadow(go, new Vector2(4f, -4f), KaplaoUiTheme.TokenInkBorder);
            go.AddComponent<UiButtonLeanScale>();

            var btn = go.GetComponent<Button>();
            var cb = btn.colors;
            cb.normalColor = bgNormal;
            cb.highlightedColor = bgHover;
            cb.pressedColor = bgNormal;
            cb.selectedColor = bgHover;
            btn.colors = cb;

            labelOut = CreateText(go.transform, "Text", label, 14f, FontStyles.Bold, textColor, TextAlignmentOptions.Center);
            StretchFill(labelOut.rectTransform);
            return go.GetComponent<Button>();
        }

        TextMeshProUGUI CreateText(Transform parent, string name, string text, float fontSize, FontStyles style, Color color, TextAlignmentOptions align)
        {
            var go = new GameObject(name, typeof(RectTransform), typeof(TextMeshProUGUI));
            go.transform.SetParent(parent, false);
            var tmp = go.GetComponent<TextMeshProUGUI>();
            if (sharedFont != null)
                tmp.font = sharedFont;
            tmp.text = text;
            tmp.fontSize = fontSize;
            tmp.fontStyle = style;
            tmp.color = color;
            tmp.alignment = align;
            tmp.raycastTarget = false;
            return tmp;
        }

        static void StretchFill(RectTransform rt)
        {
            rt.anchorMin = Vector2.zero;
            rt.anchorMax = Vector2.one;
            rt.offsetMin = Vector2.zero;
            rt.offsetMax = Vector2.zero;
        }

        static void AnchorRight(RectTransform rt, Vector2 pos, Vector2 size)
        {
            rt.anchorMin = new Vector2(1f, 0.5f);
            rt.anchorMax = new Vector2(1f, 0.5f);
            rt.pivot = new Vector2(1f, 0.5f);
            rt.anchoredPosition = pos;
            rt.sizeDelta = size;
        }
    }
}
