using System;
using System.Collections;
using System.Collections.Generic;
using KaplaoGames.Client;
using KaplaoGames.Network;
using KaplaoGames.Shared;
using KaplaoGames.UI.Animation;
using KaplaoGames.UI.Theme;
using TMPro;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace KaplaoGames.UI
{
    public sealed class KaplaoDuelMatchUi : MonoBehaviour
    {
        static KaplaoDuelMatchUi instance;
        static bool hookRegistered;

        TMP_FontAsset sharedFont;
        Canvas rootCanvas;

        // Top HUD Bar
        GameObject topHudRoot;
        TextMeshProUGUI hudPlayersScoreText;
        TextMeshProUGUI hudMapTitleText;
        Image hudRankBg;
        TextMeshProUGUI hudRankText;
        TextMeshProUGUI hudTimerText;

        // Waiting For Opponent
        GameObject waitingRoot;
        TextMeshProUGUI waitingText;
        TextMeshProUGUI waitingTimerText;

        // Map Select Modal
        GameObject mapSelectRoot;
        TextMeshProUGUI mapSelectHeaderText;
        TextMeshProUGUI mapSelectTimerText;
        readonly List<Button> rankFilterButtons = new List<Button>();
        readonly List<TextMeshProUGUI> rankFilterTexts = new List<TextMeshProUGUI>();
        readonly string[] rankFilters = { "ALL", "F", "E", "D", "C", "B", "A", "S" };
        string selectedRankFilter = "ALL";
        Transform mapListContent;
        bool pickSentThisTurn;

        // Loading Map Overlay
        GameObject loadingRoot;
        TextMeshProUGUI loadingMapTitleText;
        Image loadingRankBg;
        TextMeshProUGUI loadingRankText;
        TextMeshProUGUI loadingYouStatusText;
        TextMeshProUGUI loadingOppNameText;
        TextMeshProUGUI loadingOppStatusText;

        // Countdown Overlay
        GameObject countdownRoot;
        TextMeshProUGUI countdownText;

        // Round End Banner
        GameObject roundEndRoot;
        TextMeshProUGUI roundEndWinnerText;
        TextMeshProUGUI roundEndScoreText;

        // Match End Modal
        GameObject matchEndRoot;
        TextMeshProUGUI matchEndResultText;
        TextMeshProUGUI matchEndScoreText;
        TextMeshProUGUI matchEndNoteText;
        Button returnMenuButton;
        TextMeshProUGUI returnMenuButtonText;

        int lastSentLoadedRound = -1;
        Coroutine mapLoadedCoroutine;
        bool editorHudHidden;
        string lastMapListFingerprint;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void RegisterHooks()
        {
            if (hookRegistered)
                return;
            hookRegistered = true;

            KaplaoDuelClientEvents.StateUpdated += OnAnyDuelEvent;
            KaplaoDuelClientEvents.CatalogReceived += OnAnyCatalogEvent;
            SceneManager.sceneLoaded += OnSceneLoaded;
        }

        static void OnSceneLoaded(Scene scene, LoadSceneMode mode)
        {
            if (KaplaoDuelClientEvents.IsInDuelMatch)
                EnsureInstance();
        }

        static void OnAnyCatalogEvent(KaplaoDuelMapEntry[] _)
        {
            EnsureInstance();
        }

        static void OnAnyDuelEvent(KaplaoDuelMatchStatePayload state)
        {
            EnsureInstance();
        }

        public static void EnsureInstance()
        {
            if (instance != null)
                return;

            instance = FindFirstObjectByType<KaplaoDuelMatchUi>();
            if (instance != null)
                return;

            Canvas canvas = null;
            foreach (var c in FindObjectsByType<Canvas>(FindObjectsSortMode.None))
            {
                if (c != null && c.isActiveAndEnabled && c.renderMode != RenderMode.WorldSpace)
                {
                    canvas = c;
                    if (c.renderMode == RenderMode.ScreenSpaceOverlay)
                        break;
                }
            }
            if (canvas == null)
                return;

            var go = new GameObject("KaplaoDuelMatchUi", typeof(RectTransform));
            go.transform.SetParent(canvas.transform, false);
            instance = go.AddComponent<KaplaoDuelMatchUi>();
        }

        void Awake()
        {
            if (instance != null && instance != this)
            {
                Destroy(gameObject);
                return;
            }
            instance = this;
            EnsureBuilt();
            KaplaoDuelClientEvents.StateUpdated += ApplyState;
            KaplaoDuelClientEvents.DuelSessionReset += OnDuelReset;
            LanguagePreference.Changed += OnLanguageChanged;

            if (KaplaoDuelClientEvents.LatestState != null)
                ApplyState(KaplaoDuelClientEvents.LatestState);
        }

        void OnDestroy()
        {
            KaplaoDuelClientEvents.StateUpdated -= ApplyState;
            KaplaoDuelClientEvents.DuelSessionReset -= OnDuelReset;
            LanguagePreference.Changed -= OnLanguageChanged;
            if (instance == this)
                instance = null;
        }

        void OnLanguageChanged()
        {
            if (KaplaoDuelClientEvents.LatestState != null)
                ApplyState(KaplaoDuelClientEvents.LatestState);
        }

        void OnDuelReset()
        {
            lastSentLoadedRound = -1;
            pickSentThisTurn = false;
            HideAllOverlays();
            if (topHudRoot != null)
                topHudRoot.SetActive(false);
        }

        void HideEditorControlsIfNeeded()
        {
            if (editorHudHidden || !KaplaoDuelClientEvents.IsInDuelMatch)
                return;
            editorHudHidden = true;

            var createUi = FindFirstObjectByType<KaplaoGames.Client.KaplaoCreateModeUi>(FindObjectsInactive.Include);
            if (createUi != null)
                createUi.gameObject.SetActive(false);

            var codeUi = FindFirstObjectByType<KaplaoGames.Client.KaplaoCodeModeUi>(FindObjectsInactive.Include);
            if (codeUi != null)
                codeUi.gameObject.SetActive(false);

            if (rootCanvas != null)
            {
                string[] namesToHide = { "ModeSwitcher", "TopModeSwitcher", "EditorHud", "EditorPanel", "CreateButton", "CodeButton", "UsualButton" };
                Transform[] allChildren = rootCanvas.GetComponentsInChildren<Transform>(true);
                for (int i = 0; i < allChildren.Length; i++)
                {
                    Transform t = allChildren[i];
                    if (t == null) continue;
                    for (int j = 0; j < namesToHide.Length; j++)
                    {
                        if (string.Equals(t.name, namesToHide[j], StringComparison.Ordinal))
                        {
                            t.gameObject.SetActive(false);
                            break;
                        }
                    }
                }
            }
        }

        void ApplyState(KaplaoDuelMatchStatePayload state)
        {
            if (state == null)
                return;

            EnsureBuilt();
            HideEditorControlsIfNeeded();
            HideAllOverlays();

            // Persistent Top HUD
            if (topHudRoot != null)
                topHudRoot.SetActive(true);

            string pA = string.IsNullOrWhiteSpace(state.playerANickname) ? "Player A" : state.playerANickname;
            string pB = string.IsNullOrWhiteSpace(state.playerBNickname) ? "Player B" : state.playerBNickname;
            if (hudPlayersScoreText != null)
                hudPlayersScoreText.text = $"{pA}  {state.scoreA} : {state.scoreB}  {pB}";

            if (hudMapTitleText != null)
                hudMapTitleText.text = string.IsNullOrWhiteSpace(state.currentMapTitle) ? "-" : state.currentMapTitle;

            ApplyRankBadge(hudRankBg, hudRankText, state.currentMapRank);

            if (hudTimerText != null)
            {
                float t = string.Equals(state.phase, "Racing", StringComparison.OrdinalIgnoreCase)
                    ? state.raceElapsedSeconds
                    : state.phaseTimeRemaining;
                TimeSpan ts = TimeSpan.FromSeconds(Mathf.Max(0f, t));
                int tenths = Mathf.FloorToInt((Mathf.Max(0f, t) - Mathf.Floor(Mathf.Max(0f, t))) * 10f);
                hudTimerText.text = $"{ts.Minutes:00}:{ts.Seconds:00}.{tenths}";
            }

            string phase = state.phase ?? string.Empty;
            if (string.Equals(phase, "WaitingForPlayers", StringComparison.OrdinalIgnoreCase))
            {
                if (waitingRoot != null) waitingRoot.SetActive(true);
                if (waitingText != null) waitingText.text = Loc("Waiting for opponent...").ToUpperInvariant();
                if (waitingTimerText != null) waitingTimerText.text = $"{Mathf.CeilToInt(Mathf.Max(0f, state.phaseTimeRemaining))}s";
            }
            else if (string.Equals(phase, "MapSelect", StringComparison.OrdinalIgnoreCase))
            {
                Cursor.visible = true;
                Cursor.lockState = CursorLockMode.None;
                if (mapSelectRoot != null) mapSelectRoot.SetActive(true);

                string roundStr = string.Format(Loc("Round {0}"), Mathf.Max(1, state.roundNumber));
                string turnStr = state.isMyPickTurn
                    ? Loc("Your Pick")
                    : string.Format(Loc("Waiting for {0} to pick"), string.IsNullOrWhiteSpace(state.pickerNickname) ? "Opponent" : state.pickerNickname);

                if (mapSelectHeaderText != null)
                    mapSelectHeaderText.text = $"{roundStr} - {turnStr}".ToUpperInvariant();
                if (mapSelectTimerText != null)
                    mapSelectTimerText.text = $"{Mathf.CeilToInt(Mathf.Max(0f, state.phaseTimeRemaining))}s";

                if (!state.isMyPickTurn)
                    pickSentThisTurn = false;

                string fp = $"{phase}|{state.roundNumber}|{state.isMyPickTurn}|{pickSentThisTurn}|{selectedRankFilter}|{state.playedMapIds?.Length ?? 0}|{KaplaoDuelClientEvents.CachedMapCatalog?.Length ?? 0}";
                if (fp != lastMapListFingerprint)
                {
                    lastMapListFingerprint = fp;
                    RebuildMapList(state);
                }
            }
            else if (string.Equals(phase, "LoadingMap", StringComparison.OrdinalIgnoreCase))
            {
                if (loadingRoot != null) loadingRoot.SetActive(true);
                if (loadingMapTitleText != null)
                    loadingMapTitleText.text = (state.currentMapTitle ?? string.Empty).ToUpperInvariant();
                ApplyRankBadge(loadingRankBg, loadingRankText, state.currentMapRank);

                if (loadingYouStatusText != null)
                {
                    loadingYouStatusText.text = Loc(state.myMapLoaded ? "Ready" : "Loading...").ToUpperInvariant();
                    loadingYouStatusText.color = state.myMapLoaded ? KaplaoUiTheme.TokenAccentSuccess : KaplaoUiTheme.TokenAccentPrimary;
                }

                string oppName = state.amIPlayerA ? pB : pA;
                if (loadingOppNameText != null)
                    loadingOppNameText.text = oppName.ToUpperInvariant();
                if (loadingOppStatusText != null)
                {
                    loadingOppStatusText.text = Loc(state.opponentMapLoaded ? "Ready" : "Loading...").ToUpperInvariant();
                    loadingOppStatusText.color = state.opponentMapLoaded ? KaplaoUiTheme.TokenAccentSuccess : KaplaoUiTheme.TokenAccentPrimary;
                }

                if (state.serverMapReady && lastSentLoadedRound != state.roundNumber && mapLoadedCoroutine == null)
                    mapLoadedCoroutine = StartCoroutine(SendMapLoadedAfterSettle(state.roundNumber));
            }
            else if (string.Equals(phase, "Countdown", StringComparison.OrdinalIgnoreCase))
            {
                pickSentThisTurn = false;
                if (countdownRoot != null) countdownRoot.SetActive(true);
                int sec = Mathf.CeilToInt(Mathf.Max(0f, state.countdownSeconds));
                if (countdownText != null)
                    countdownText.text = sec > 0 ? sec.ToString() : "GO!";
            }
            else if (string.Equals(phase, "RoundEnd", StringComparison.OrdinalIgnoreCase))
            {
                if (roundEndRoot != null) roundEndRoot.SetActive(true);
                string winner = string.IsNullOrWhiteSpace(state.lastRoundWinnerNickname) ? "-" : state.lastRoundWinnerNickname;
                if (roundEndWinnerText != null)
                    roundEndWinnerText.text = string.Format(Loc("Round Winner: {0}"), winner).ToUpperInvariant();
                if (roundEndScoreText != null)
                    roundEndScoreText.text = $"{state.lastRoundDurationSec:0.00}s   |   {state.scoreA} : {state.scoreB}";
            }
            else if (string.Equals(phase, "MatchEnd", StringComparison.OrdinalIgnoreCase))
            {
                Cursor.visible = true;
                Cursor.lockState = CursorLockMode.None;
                if (matchEndRoot != null) matchEndRoot.SetActive(true);
                if (matchEndResultText != null)
                {
                    matchEndResultText.text = Loc(state.didIWin ? "Victory" : "Defeat").ToUpperInvariant();
                    matchEndResultText.color = state.didIWin ? KaplaoUiTheme.TokenAccentSuccess : KaplaoUiTheme.TokenAccentDanger;
                }
                if (matchEndScoreText != null)
                    matchEndScoreText.text = $"{state.scoreA} : {state.scoreB}";
                if (matchEndNoteText != null)
                {
                    bool forfeit = string.Equals(state.finishReason, "forfeit", StringComparison.OrdinalIgnoreCase);
                    matchEndNoteText.text = forfeit ? Loc("Opponent forfeited") : string.Empty;
                }
                if (returnMenuButtonText != null)
                    returnMenuButtonText.text = Loc("Return to Menu").ToUpperInvariant();
            }
        }

        IEnumerator SendMapLoadedAfterSettle(int roundNumber)
        {
            yield return new WaitForSecondsRealtime(0.6f);
            mapLoadedCoroutine = null;
            if (lastSentLoadedRound == roundNumber)
                yield break;

            var localPlayer = FindLocalNetworkPlayer();
            if (localPlayer != null)
            {
                lastSentLoadedRound = roundNumber;
                localPlayer.CmdDuelMapLoaded(roundNumber);
            }
        }

        static NetworkPlayer FindLocalNetworkPlayer()
        {
            var players = FindObjectsByType<NetworkPlayer>(FindObjectsSortMode.None);
            for (int i = 0; i < players.Length; i++)
            {
                if (players[i] != null && players[i].isLocalPlayer)
                    return players[i];
            }
            return null;
        }

        void RebuildMapList(KaplaoDuelMatchStatePayload state)
        {
            if (mapListContent == null)
                return;

            for (int i = mapListContent.childCount - 1; i >= 0; i--)
                Destroy(mapListContent.GetChild(i).gameObject);

            KaplaoDuelMapEntry[] catalog = KaplaoDuelClientEvents.CachedMapCatalog ?? Array.Empty<KaplaoDuelMapEntry>();
            var played = new HashSet<string>(state.playedMapIds ?? Array.Empty<string>(), StringComparer.OrdinalIgnoreCase);

            for (int i = 0; i < catalog.Length; i++)
            {
                KaplaoDuelMapEntry map = catalog[i];
                if (map == null)
                    continue;
                if (!string.Equals(selectedRankFilter, "ALL", StringComparison.OrdinalIgnoreCase) &&
                    !string.Equals(map.rank, selectedRankFilter, StringComparison.OrdinalIgnoreCase))
                    continue;

                bool isPlayed = played.Contains(map.id);
                CreateMapRow(map, isPlayed, state.isMyPickTurn && !pickSentThisTurn, i % 2 == 1);
            }
        }

        void CreateMapRow(KaplaoDuelMapEntry map, bool isPlayed, bool canPick, bool alt)
        {
            var rowGo = new GameObject("MapRow_" + map.id, typeof(RectTransform), typeof(Image), typeof(LayoutElement));
            rowGo.transform.SetParent(mapListContent, false);
            var le = rowGo.GetComponent<LayoutElement>();
            le.preferredHeight = 46f;
            le.minHeight = 46f;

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

            // Rank Tag
            var rankGo = new GameObject("RankTag", typeof(RectTransform), typeof(Image), typeof(LayoutElement));
            rankGo.transform.SetParent(rowGo.transform, false);
            var rLe = rankGo.GetComponent<LayoutElement>();
            rLe.preferredWidth = 64f;
            rLe.preferredHeight = 26f;
            var rImg = rankGo.GetComponent<Image>();
            rImg.sprite = KaplaoUiSprites.Rect(0);
            rImg.type = Image.Type.Sliced;
            KaplaoUiStyler.EnsureChildBorder(rankGo.transform, 2, 0, KaplaoUiTheme.TokenInkBorder);
            var rTxt = CreateText(rankGo.transform, "RankText", string.Empty, 12f, FontStyles.Bold, KaplaoUiTheme.TokenTextPrimary, TextAlignmentOptions.Center);
            StretchFill(rTxt.rectTransform);
            ApplyRankBadge(rImg, rTxt, map.rank);

            // Title
            var titleTxt = CreateText(rowGo.transform, "Title", map.title ?? map.id, 14f, FontStyles.Bold, KaplaoUiTheme.TokenTextPrimary, TextAlignmentOptions.Left);
            var tLe = titleTxt.gameObject.AddComponent<LayoutElement>();
            tLe.flexibleWidth = 1f;

            // Pick Button
            string btnLabel = isPlayed ? Loc("Played").ToUpperInvariant() : Loc("Pick").ToUpperInvariant();
            Color btnBg = isPlayed
                ? KaplaoUiTheme.TokenAccentSecondary
                : (canPick ? KaplaoUiTheme.TokenAccentPrimary : KaplaoUiTheme.TokenAccentSecondary);
            Color btnTxtCol = (!isPlayed && canPick) ? KaplaoUiTheme.TokenTextOnAccent : KaplaoUiTheme.TokenTextMuted;

            var btn = CreateStyledButton(rowGo.transform, "PickButton", btnLabel, Vector2.zero, new Vector2(100f, 32f),
                btnBg, KaplaoUiTheme.TokenAccentPrimaryHover, btnTxtCol, out _);
            var bLe = btn.gameObject.AddComponent<LayoutElement>();
            bLe.preferredWidth = 100f;
            bLe.preferredHeight = 32f;
            btn.interactable = !isPlayed && canPick;

            string capturedId = map.id;
            btn.onClick.AddListener(() =>
            {
                if (pickSentThisTurn)
                    return;
                var local = FindLocalNetworkPlayer();
                if (local != null)
                {
                    pickSentThisTurn = true;
                    local.CmdDuelPickMap(capturedId);
                }
            });
        }

        void SelectRankFilter(string rank)
        {
            selectedRankFilter = rank;
            for (int i = 0; i < rankFilterButtons.Count; i++)
            {
                bool active = string.Equals(rankFilters[i], selectedRankFilter, StringComparison.OrdinalIgnoreCase);
                Button btn = rankFilterButtons[i];
                if (btn != null)
                {
                    var img = btn.GetComponent<Image>();
                    if (img != null)
                        img.color = Color.white;

                    Color baseCol = active ? KaplaoUiTheme.TokenAccentPrimary : KaplaoUiTheme.TokenAccentSecondary;
                    ColorBlock cb = btn.colors;
                    cb.normalColor = baseCol;
                    cb.highlightedColor = active ? KaplaoUiTheme.TokenAccentPrimary : KaplaoUiTheme.TokenButtonHover;
                    cb.pressedColor = active ? KaplaoUiTheme.TokenAccentPrimary : KaplaoUiTheme.TokenButtonPressed;
                    cb.selectedColor = baseCol;
                    btn.colors = cb;
                }
                if (rankFilterTexts[i] != null)
                    rankFilterTexts[i].color = active ? KaplaoUiTheme.TokenTextOnAccent : KaplaoUiTheme.TokenTextPrimary;
            }

            if (KaplaoDuelClientEvents.LatestState != null)
                RebuildMapList(KaplaoDuelClientEvents.LatestState);
        }

        static void ApplyRankBadge(Image bg, TextMeshProUGUI txt, string rank)
        {
            string r = string.IsNullOrWhiteSpace(rank) ? "-" : rank.Trim().ToUpperInvariant();
            if (txt != null)
                txt.text = r;

            Color bgCol = new Color32(113, 113, 122, 255); // F
            Color fgCol = KaplaoUiTheme.TokenTextPrimary;

            switch (r)
            {
                case "E": bgCol = new Color32(100, 116, 139, 255); break;
                case "D": bgCol = new Color32(34, 197, 94, 255); fgCol = KaplaoUiTheme.TokenTextOnAccent; break;
                case "C": bgCol = new Color32(59, 130, 246, 255); break;
                case "B": bgCol = new Color32(217, 70, 239, 255); break;
                case "A": bgCol = new Color32(255, 149, 0, 255); fgCol = KaplaoUiTheme.TokenTextOnAccent; break;
                case "S": bgCol = new Color32(255, 45, 85, 255); break;
            }

            if (bg != null) bg.color = bgCol;
            if (txt != null) txt.color = fgCol;
        }

        void HideAllOverlays()
        {
            if (waitingRoot != null) waitingRoot.SetActive(false);
            if (mapSelectRoot != null) mapSelectRoot.SetActive(false);
            if (loadingRoot != null) loadingRoot.SetActive(false);
            if (countdownRoot != null) countdownRoot.SetActive(false);
            if (roundEndRoot != null) roundEndRoot.SetActive(false);
            if (matchEndRoot != null) matchEndRoot.SetActive(false);
        }

        static string Loc(string key) => GameLocalization.Get(key);

        void EnsureBuilt()
        {
            if (topHudRoot != null)
                return;

            rootCanvas = GetComponentInParent<Canvas>() ?? FindFirstObjectByType<Canvas>();
            if (sharedFont == null && rootCanvas != null)
            {
                var anyTmp = rootCanvas.GetComponentInChildren<TextMeshProUGUI>(true);
                if (anyTmp != null)
                    sharedFont = anyTmp.font;
            }

            // A. Persistent Top HUD Bar
            topHudRoot = CreateBox("DuelTopHud", transform, new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0f, -12f), new Vector2(680f, 48f),
                KaplaoUiTheme.TokenSurfacePanel, 2, 0);
            var hudLayout = topHudRoot.AddComponent<HorizontalLayoutGroup>();
            hudLayout.padding = new RectOffset(14, 14, 6, 6);
            hudLayout.spacing = 12f;
            hudLayout.childAlignment = TextAnchor.MiddleCenter;
            hudLayout.childControlWidth = true;
            hudLayout.childControlHeight = true;
            hudLayout.childForceExpandWidth = false;

            hudPlayersScoreText = CreateText(topHudRoot.transform, "PlayersScore", "A  0 : 0  B", 14f, FontStyles.Bold, KaplaoUiTheme.TokenTextPrimary, TextAlignmentOptions.Left);
            hudPlayersScoreText.gameObject.AddComponent<LayoutElement>().flexibleWidth = 1f;

            hudMapTitleText = CreateText(topHudRoot.transform, "MapTitle", "-", 14f, FontStyles.Bold, KaplaoUiTheme.TokenTextMuted, TextAlignmentOptions.Center);
            hudMapTitleText.gameObject.AddComponent<LayoutElement>().preferredWidth = 180f;

            var rankGo = CreateBox("HudRank", topHudRoot.transform, Vector2.zero, Vector2.zero, Vector2.zero, new Vector2(38f, 26f),
                KaplaoUiTheme.TokenAccentSecondary, 2, 0);
            var rLe = rankGo.AddComponent<LayoutElement>();
            rLe.preferredWidth = 38f;
            rLe.preferredHeight = 26f;
            hudRankBg = rankGo.GetComponent<Image>();
            hudRankText = CreateText(rankGo.transform, "Text", "-", 12f, FontStyles.Bold, KaplaoUiTheme.TokenTextPrimary, TextAlignmentOptions.Center);
            StretchFill(hudRankText.rectTransform);

            hudTimerText = CreateText(topHudRoot.transform, "Timer", "00:00.0", 14f, FontStyles.Bold, KaplaoUiTheme.TokenAccentPrimary, TextAlignmentOptions.Right);
            hudTimerText.gameObject.AddComponent<LayoutElement>().preferredWidth = 84f;
            topHudRoot.SetActive(false);

            // B. Waiting For Opponent
            waitingRoot = CreateBox("DuelWaitingOverlay", transform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(460f, 120f),
                KaplaoUiTheme.TokenSurfacePanel, 3, 4);
            waitingText = CreateText(waitingRoot.transform, "Text", "WAITING FOR OPPONENT...", 16f, FontStyles.Bold, KaplaoUiTheme.TokenTextPrimary, TextAlignmentOptions.Center);
            waitingText.rectTransform.anchoredPosition = new Vector2(0f, 16f);
            waitingText.rectTransform.sizeDelta = new Vector2(420f, 40f);
            waitingTimerText = CreateText(waitingRoot.transform, "Timer", "30s", 20f, FontStyles.Bold, KaplaoUiTheme.TokenAccentPrimary, TextAlignmentOptions.Center);
            waitingTimerText.rectTransform.anchoredPosition = new Vector2(0f, -24f);
            waitingTimerText.rectTransform.sizeDelta = new Vector2(200f, 36f);
            waitingRoot.SetActive(false);

            // C. Map Select Modal
            mapSelectRoot = CreateBox("DuelMapSelectModal", transform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(720f, 520f),
                KaplaoUiTheme.TokenSurfacePanel, 3, 4);
            mapSelectHeaderText = CreateText(mapSelectRoot.transform, "Header", "ROUND 1 — PICK A MAP", 20f, FontStyles.Bold, KaplaoUiTheme.TokenTextPrimary, TextAlignmentOptions.Left);
            mapSelectHeaderText.rectTransform.anchorMin = new Vector2(0f, 1f);
            mapSelectHeaderText.rectTransform.anchorMax = new Vector2(0.8f, 1f);
            mapSelectHeaderText.rectTransform.offsetMin = new Vector2(20f, -52f);
            mapSelectHeaderText.rectTransform.offsetMax = new Vector2(0f, -12f);

            mapSelectTimerText = CreateText(mapSelectRoot.transform, "Timer", "15s", 20f, FontStyles.Bold, KaplaoUiTheme.TokenAccentPrimary, TextAlignmentOptions.Right);
            mapSelectTimerText.rectTransform.anchorMin = new Vector2(0.8f, 1f);
            mapSelectTimerText.rectTransform.anchorMax = new Vector2(1f, 1f);
            mapSelectTimerText.rectTransform.offsetMin = new Vector2(0f, -52f);
            mapSelectTimerText.rectTransform.offsetMax = new Vector2(-20f, -12f);

            var tabsRow = new GameObject("RankTabs", typeof(RectTransform), typeof(HorizontalLayoutGroup));
            tabsRow.transform.SetParent(mapSelectRoot.transform, false);
            var tRt = tabsRow.GetComponent<RectTransform>();
            tRt.anchorMin = new Vector2(0f, 1f);
            tRt.anchorMax = new Vector2(1f, 1f);
            tRt.offsetMin = new Vector2(20f, -96f);
            tRt.offsetMax = new Vector2(-20f, -60f);
            var tLayout = tabsRow.GetComponent<HorizontalLayoutGroup>();
            tLayout.spacing = 6f;
            tLayout.childControlWidth = true;
            tLayout.childControlHeight = true;
            tLayout.childForceExpandWidth = true;

            for (int i = 0; i < rankFilters.Length; i++)
            {
                string r = rankFilters[i];
                bool isAll = r == "ALL";
                var btn = CreateStyledButton(tabsRow.transform, "Tab_" + r, r, Vector2.zero, new Vector2(60f, 32f),
                    isAll ? KaplaoUiTheme.TokenAccentPrimary : KaplaoUiTheme.TokenAccentSecondary,
                    KaplaoUiTheme.TokenAccentPrimaryHover,
                    isAll ? KaplaoUiTheme.TokenTextOnAccent : KaplaoUiTheme.TokenTextPrimary,
                    out TextMeshProUGUI txt);
                btn.onClick.AddListener(() => SelectRankFilter(r));
                rankFilterButtons.Add(btn);
                rankFilterTexts.Add(txt);
            }

            var scrollGo = CreateBox("MapScroll", mapSelectRoot.transform, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero,
                KaplaoUiTheme.TokenBgVoid, 2, 0);
            var scRt = scrollGo.GetComponent<RectTransform>();
            scRt.anchorMin = Vector2.zero;
            scRt.anchorMax = Vector2.one;
            scRt.offsetMin = new Vector2(20f, 20f);
            scRt.offsetMax = new Vector2(-20f, -108f);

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
            content.GetComponent<ContentSizeFitter>().verticalFit = ContentSizeFitter.FitMode.PreferredSize;

            var sr = scrollGo.AddComponent<ScrollRect>();
            sr.viewport = viewport.GetComponent<RectTransform>();
            sr.content = ctRt;
            sr.horizontal = false;
            sr.vertical = true;
            sr.scrollSensitivity = 28f;
            mapListContent = content.transform;
            mapSelectRoot.SetActive(false);

            // D. Map Loading Overlay
            loadingRoot = CreateBox("DuelLoadingOverlay", transform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(520f, 240f),
                KaplaoUiTheme.TokenSurfacePanel, 3, 4);
            loadingMapTitleText = CreateText(loadingRoot.transform, "MapTitle", "MAP", 24f, FontStyles.Bold, KaplaoUiTheme.TokenTextPrimary, TextAlignmentOptions.Center);
            loadingMapTitleText.rectTransform.anchoredPosition = new Vector2(0f, 64f);
            loadingMapTitleText.rectTransform.sizeDelta = new Vector2(460f, 40f);

            var lRankGo = CreateBox("RankBadge", loadingRoot.transform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0f, 16f), new Vector2(72f, 32f),
                KaplaoUiTheme.TokenAccentSecondary, 2, 0);
            loadingRankBg = lRankGo.GetComponent<Image>();
            loadingRankText = CreateText(lRankGo.transform, "Text", "A", 16f, FontStyles.Bold, KaplaoUiTheme.TokenTextPrimary, TextAlignmentOptions.Center);
            StretchFill(loadingRankText.rectTransform);

            var youLabel = CreateText(loadingRoot.transform, "YouLabel", Loc("You").ToUpperInvariant(), 12f, FontStyles.Bold, KaplaoUiTheme.TokenTextMuted, TextAlignmentOptions.Center);
            youLabel.rectTransform.anchoredPosition = new Vector2(-120f, -44f);
            youLabel.rectTransform.sizeDelta = new Vector2(180f, 24f);
            loadingYouStatusText = CreateText(loadingRoot.transform, "YouStatus", "LOADING...", 16f, FontStyles.Bold, KaplaoUiTheme.TokenAccentPrimary, TextAlignmentOptions.Center);
            loadingYouStatusText.rectTransform.anchoredPosition = new Vector2(-120f, -72f);
            loadingYouStatusText.rectTransform.sizeDelta = new Vector2(180f, 30f);

            loadingOppNameText = CreateText(loadingRoot.transform, "OppLabel", "OPPONENT", 12f, FontStyles.Bold, KaplaoUiTheme.TokenTextMuted, TextAlignmentOptions.Center);
            loadingOppNameText.rectTransform.anchoredPosition = new Vector2(120f, -44f);
            loadingOppNameText.rectTransform.sizeDelta = new Vector2(180f, 24f);
            loadingOppStatusText = CreateText(loadingRoot.transform, "OppStatus", "LOADING...", 16f, FontStyles.Bold, KaplaoUiTheme.TokenAccentPrimary, TextAlignmentOptions.Center);
            loadingOppStatusText.rectTransform.anchoredPosition = new Vector2(120f, -72f);
            loadingOppStatusText.rectTransform.sizeDelta = new Vector2(180f, 30f);
            loadingRoot.SetActive(false);

            // E. Countdown Overlay
            countdownRoot = new GameObject("DuelCountdownOverlay", typeof(RectTransform));
            countdownRoot.transform.SetParent(transform, false);
            StretchFill(countdownRoot.GetComponent<RectTransform>());
            countdownText = CreateText(countdownRoot.transform, "Number", "3", 84f, FontStyles.Bold, KaplaoUiTheme.TokenAccentPrimary, TextAlignmentOptions.Center);
            countdownText.rectTransform.sizeDelta = new Vector2(300f, 140f);
            var outline = countdownText.gameObject.AddComponent<Outline>();
            outline.effectColor = Color.black;
            outline.effectDistance = new Vector2(4f, -4f);
            countdownRoot.SetActive(false);

            // F. Round End Banner
            roundEndRoot = CreateBox("DuelRoundEndBanner", transform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(520f, 130f),
                KaplaoUiTheme.TokenSurfacePanel, 3, 4);
            roundEndWinnerText = CreateText(roundEndRoot.transform, "Winner", "ROUND WINNER", 20f, FontStyles.Bold, KaplaoUiTheme.TokenAccentPrimary, TextAlignmentOptions.Center);
            roundEndWinnerText.rectTransform.anchoredPosition = new Vector2(0f, 20f);
            roundEndWinnerText.rectTransform.sizeDelta = new Vector2(480f, 40f);
            roundEndScoreText = CreateText(roundEndRoot.transform, "Score", "0.00s | 1 : 0", 16f, FontStyles.Bold, KaplaoUiTheme.TokenTextPrimary, TextAlignmentOptions.Center);
            roundEndScoreText.rectTransform.anchoredPosition = new Vector2(0f, -24f);
            roundEndScoreText.rectTransform.sizeDelta = new Vector2(480f, 32f);
            roundEndRoot.SetActive(false);

            // G. Match End Modal
            matchEndRoot = CreateBox("DuelMatchEndModal", transform, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(480f, 280f),
                KaplaoUiTheme.TokenSurfacePanel, 3, 4);
            matchEndResultText = CreateText(matchEndRoot.transform, "Result", "VICTORY", 32f, FontStyles.Bold, KaplaoUiTheme.TokenAccentSuccess, TextAlignmentOptions.Center);
            matchEndResultText.rectTransform.anchoredPosition = new Vector2(0f, 76f);
            matchEndResultText.rectTransform.sizeDelta = new Vector2(420f, 50f);
            matchEndScoreText = CreateText(matchEndRoot.transform, "Score", "3 : 1", 24f, FontStyles.Bold, KaplaoUiTheme.TokenTextPrimary, TextAlignmentOptions.Center);
            matchEndScoreText.rectTransform.anchoredPosition = new Vector2(0f, 22f);
            matchEndScoreText.rectTransform.sizeDelta = new Vector2(300f, 40f);
            matchEndNoteText = CreateText(matchEndRoot.transform, "Note", string.Empty, 14f, FontStyles.Normal, KaplaoUiTheme.TokenTextMuted, TextAlignmentOptions.Center);
            matchEndNoteText.rectTransform.anchoredPosition = new Vector2(0f, -18f);
            matchEndNoteText.rectTransform.sizeDelta = new Vector2(420f, 28f);
            returnMenuButton = CreateStyledButton(matchEndRoot.transform, "ReturnMenuButton", "RETURN TO MENU", new Vector2(0f, -78f), new Vector2(240f, 46f),
                KaplaoUiTheme.TokenAccentPrimary, KaplaoUiTheme.TokenAccentPrimaryHover, KaplaoUiTheme.TokenTextOnAccent, out returnMenuButtonText);
            returnMenuButton.onClick.AddListener(() =>
            {
                KaplaoDuelClientEvents.Reset();
                if (KaplaoNetworkManager.Instance != null)
                    KaplaoNetworkManager.Instance.StopClient();
            });
            matchEndRoot.SetActive(false);
        }

        GameObject CreateBox(string name, Transform parent, Vector2 anchorMin, Vector2 anchorMax, Vector2 pos, Vector2 size,
            Color bg, int borderPx, int radiusPx)
        {
            var go = new GameObject(name, typeof(RectTransform), typeof(Image));
            go.transform.SetParent(parent, false);
            var rt = go.GetComponent<RectTransform>();
            rt.anchorMin = anchorMin;
            rt.anchorMax = anchorMax;
            rt.anchoredPosition = pos;
            rt.sizeDelta = size;
            var img = go.GetComponent<Image>();
            img.sprite = KaplaoUiSprites.Rect(radiusPx);
            img.type = Image.Type.Sliced;
            img.color = bg;
            if (borderPx > 0)
                KaplaoUiStyler.EnsureChildBorder(go.transform, borderPx, radiusPx, KaplaoUiTheme.TokenInkBorder);
            if (radiusPx >= 4)
                KaplaoUiStyler.EnsureHardShadow(go, new Vector2(8f, -8f), KaplaoUiTheme.TokenInkBorder);
            return go;
        }

        Button CreateStyledButton(Transform parent, string name, string label, Vector2 pos, Vector2 size,
            Color bgNormal, Color bgHover, Color textColor, out TextMeshProUGUI labelOut)
        {
            var go = new GameObject(name, typeof(RectTransform), typeof(Image), typeof(Button));
            go.transform.SetParent(parent, false);
            var rt = go.GetComponent<RectTransform>();
            rt.anchoredPosition = pos;
            rt.sizeDelta = size;
            var img = go.GetComponent<Image>();
            img.sprite = KaplaoUiSprites.Rect(2);
            img.type = Image.Type.Sliced;
            img.color = Color.white;
            KaplaoUiStyler.EnsureChildBorder(go.transform, 2, 2, KaplaoUiTheme.TokenInkBorder);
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

        TextMeshProUGUI CreateText(Transform parent, string name, string text, float size, FontStyles style, Color color, TextAlignmentOptions align)
        {
            var go = new GameObject(name, typeof(RectTransform), typeof(TextMeshProUGUI));
            go.transform.SetParent(parent, false);
            var tmp = go.GetComponent<TextMeshProUGUI>();
            if (sharedFont != null)
                tmp.font = sharedFont;
            tmp.text = text;
            tmp.fontSize = size;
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
    }
}
