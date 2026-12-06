#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using KaplaoGames.Client;
using KaplaoGames.Server;
using KaplaoGames.UI;
using KaplaoGames.UI.Animation;
using KaplaoGames.UI.Theme;
using TMPro;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace KaplaoGames.Editor
{
    /// <summary>
    /// Idempotent Upgrade Tool for MainMenu and SampleScene UI.
    /// Polishes all UI panels to the modern Deep Slate + Electric Cyan theme,
    /// sets up LeanTween animations, fixes masks and layouts, and preserves Inspector references.
    /// Correct execution order: Base StyleHierarchy FIRST -> Specific variants & custom panels SECOND.
    /// </summary>
    public static class KaplaoModernUiUpgradeTool
    {
        const string MainMenuScenePath = "Assets/Scenes/MainMenu.unity";
        const string SampleScenePath = "Assets/Scenes/SampleScene.unity";

        [MenuItem("Kaplao/UI Overhaul/Upgrade BOTH Scenes (Full Polish)", priority = 0)]
        public static void UpgradeBothScenes()
        {
            Debug.Log("[Kaplao] Starting full UI Overhaul for both scenes...");
            KaplaoUiSprites.ExportSpritesToResources();
            UpgradeMainMenuScene();
            UpgradeSampleScene();
            Debug.Log("[Kaplao] UI Overhaul complete for BOTH scenes!");
            if (!Application.isBatchMode)
                EditorUtility.DisplayDialog("Kaplao UI Overhaul", "Full UI polish complete for MainMenu and SampleScene!\nAll sprites, panels, inputs, and animations have been upgraded.", "Awesome!");
        }

        public static void UpgradeBothScenesBatch()
        {
            Debug.Log("[Kaplao] Starting batch UI Overhaul for both scenes...");
            KaplaoUiSprites.ExportSpritesToResources();
            UpgradeMainMenuScene();
            UpgradeSampleScene();
            Debug.Log("[Kaplao] Batch UI Overhaul complete for BOTH scenes!");
        }

        [MenuItem("Kaplao/UI Overhaul/1. Upgrade MainMenu Scene UI", priority = 10)]
        public static void UpgradeMainMenuScene()
        {
            Debug.Log("[Kaplao] Upgrading MainMenu scene UI...");
            KaplaoUiSprites.ExportSpritesToResources();

            Scene scene = EditorSceneManager.OpenScene(MainMenuScenePath, OpenSceneMode.Single);
            Canvas canvas = UnityEngine.Object.FindFirstObjectByType<Canvas>();
            if (canvas == null)
            {
                Debug.LogError("[Kaplao] Canvas not found in MainMenu.");
                return;
            }

            EnsureRuntimeSkin(canvas);
            EnsureToast(canvas);
            EnsureMenuAtmosphere(canvas);

            Transform mainPanel = canvas.transform.Find("MainPanel");
            if (mainPanel != null)
            {
                EnsureProfileBadge(mainPanel);
                EnsureShopUi(canvas, mainPanel);
            }

            // 1. BASE STYLING FIRST (force replace procedural sprites on standard elements)
            KaplaoUiStyler.StyleHierarchy(canvas.transform, forceReplaceSprites: true);

            // 2. SPECIFIC VARIANTS & REBUILD
            PolishMainMenuPanels(canvas);

            // 3. ATTACH PANEL ANIMATORS
            AttachPanelAnimator(canvas.transform.Find("SinglePlayerPanel"), PanelAnimStyle.SlideFromBottom);
            AttachPanelAnimator(canvas.transform.Find("NetworkPanel"), PanelAnimStyle.SlideFromBottom);
            AttachPanelAnimator(canvas.transform.Find("SettingsPanel"), PanelAnimStyle.PopScale);
            AttachPanelAnimator(canvas.transform.Find("NicknamePanel"), PanelAnimStyle.PopScale);
            AttachPanelAnimator(canvas.transform.Find("CreateWorldNamePanel"), PanelAnimStyle.PopScale);
            AttachPanelAnimator(canvas.transform.Find("DeleteWorldConfirmPanel/DialogBox") ?? canvas.transform.Find("DeleteWorldConfirmPanel"), PanelAnimStyle.PopScale);
            AttachPanelAnimator(canvas.transform.Find("BrowseLevelsPanel"), PanelAnimStyle.PopScale);
            AttachPanelAnimator(canvas.transform.Find("BrowseLevelsPanel/BrowseDeleteConfirmPanel"), PanelAnimStyle.PopScale);
            AttachPanelAnimator(canvas.transform.Find("ShopPanel"), PanelAnimStyle.PopScale);

            // Cleanups: remove button glows, refresh shadows, clear scroll viewports
            RemoveAllButtonGlows(canvas.transform);
            RefreshAllShadows(canvas.transform);
            CleanAllScrollViewports(canvas.transform);
            EnsureNonInteractiveRaycastsDisabled(canvas.transform);

            // 4. BIND UI REFERENCES
            MainMenuSceneUiBinder.BindMainMenuUi(canvas, scene);

            // 5. GUARANTEE PANEL VISIBILITY STATES
            SetPanelActive(canvas.transform.Find("MainPanel"), true);
            SetPanelActive(canvas.transform.Find("SettingsPanel"), false);
            SetPanelActive(canvas.transform.Find("SinglePlayerPanel"), false);
            SetPanelActive(canvas.transform.Find("NetworkPanel"), false);
            SetPanelActive(canvas.transform.Find("CreateWorldNamePanel"), false);
            SetPanelActive(canvas.transform.Find("NicknamePanel"), false);
            SetPanelActive(canvas.transform.Find("DeleteWorldConfirmPanel"), false);
            SetPanelActive(canvas.transform.Find("BrowseLevelsPanel"), false);
            SetPanelActive(canvas.transform.Find("ShopPanel"), false);
            SetPanelActive(canvas.transform.Find("KaplaoUiToastRoot"), false);

            Transform worldTmpl = canvas.transform.Find("SinglePlayerPanel/WorldScrollView/Viewport/Content/WorldEntryTemplate");
            if (worldTmpl != null) worldTmpl.gameObject.SetActive(false);
            Transform serverTmpl = canvas.transform.Find("NetworkPanel/ServerScrollView/Viewport/Content/ServerEntryTemplate");
            if (serverTmpl != null) serverTmpl.gameObject.SetActive(false);

            CenterAllButtonPivots(canvas.transform);

            EditorSceneManager.MarkSceneDirty(scene);
            EditorSceneManager.SaveScene(scene);
            Debug.Log("[Kaplao] MainMenu scene UI upgrade complete and saved.");
        }

        [MenuItem("Kaplao/UI Overhaul/2. Upgrade SampleScene UI", priority = 20)]
        public static void UpgradeSampleScene()
        {
            Debug.Log("[Kaplao] Upgrading SampleScene UI...");
            KaplaoUiSprites.ExportSpritesToResources();

            Scene scene = EditorSceneManager.OpenScene(SampleScenePath, OpenSceneMode.Single);
            Canvas canvas = UnityEngine.Object.FindFirstObjectByType<Canvas>();
            if (canvas == null)
            {
                Debug.LogError("[Kaplao] Canvas not found in SampleScene.");
                return;
            }

            EnsureRuntimeSkin(canvas);
            EnsureToast(canvas);
            EnsureHudComponents(canvas);

            // 1. BASE STYLING FIRST (force replace procedural sprites on standard elements)
            KaplaoUiStyler.StyleHierarchy(canvas.transform, forceReplaceSprites: true);

            // 2. SPECIFIC VARIANTS & REBUILD
            PolishSampleScenePauseMenu(canvas);
            PolishSampleSceneModeration(canvas);
            PolishSampleSceneChat(canvas);
            PolishSampleSceneCreateMode(canvas);
            PolishSampleSceneCodeMode(canvas);
            PolishSampleSceneHud(canvas);

            // Restore all art sprites / tool slots / icons
            RestoreSampleSceneIcons(canvas, scene);

            // 3. ATTACH PANEL ANIMATORS
            AttachPanelAnimator(canvas.transform.Find("PauseMenuRoot/PauseMenuPanel"), PanelAnimStyle.PopScale);
            AttachPanelAnimator(canvas.transform.Find("PauseMenuRoot/SaveSuccessPanel"), PanelAnimStyle.PopScale);
            AttachPanelAnimator(canvas.transform.Find("PauseMenuRoot/ExitWithoutSavePanel"), PanelAnimStyle.PopScale);
            AttachPanelAnimator(canvas.transform.Find("PauseMenuRoot/OpenToLanPanel"), PanelAnimStyle.PopScale);
            AttachPanelAnimator(canvas.transform.Find("PauseMenuRoot/PublishLevelPanel"), PanelAnimStyle.PopScale);
            AttachPanelAnimator(canvas.transform.Find("RunnerPauseMenuRoot/RunnerPauseMenuPanel") ?? canvas.transform.Find("RunnerPauseMenuRoot/PauseMenuPanel"), PanelAnimStyle.PopScale);

            Transform createMode = canvas.transform.Find("CreateModeUI");
            if (createMode != null)
            {
                AttachPanelAnimator(createMode.Find("SelectionToolbar"), PanelAnimStyle.SlideFromBottom);
                AttachPanelAnimator(createMode.Find("SettingsPanel"), PanelAnimStyle.PopScale);
                AttachPanelAnimator(createMode.Find("CreateSettingsPanel"), PanelAnimStyle.PopScale);
                AttachPanelAnimator(createMode.Find("SetGroupPanel"), PanelAnimStyle.PopScale);
                AttachPanelAnimator(createMode.Find("TileColorPanel"), PanelAnimStyle.PopScale);
                AttachPanelAnimator(createMode.Find("ParticleEditorPanel"), PanelAnimStyle.PopScale);
                AttachPanelAnimator(createMode.Find("KeyframeEditorPanel"), PanelAnimStyle.PopScale);
                AttachPanelAnimator(createMode.Find("ExecutorEditorPanel"), PanelAnimStyle.PopScale);
            }

            AttachPanelAnimator(canvas.transform.Find("HostModerationPanel") ?? canvas.transform.Find("PausePlayerListPanel"), PanelAnimStyle.PopScale);
            AttachPanelAnimator(canvas.transform.Find("BannedPlayersPanel"), PanelAnimStyle.PopScale);
            AttachPanelAnimator(canvas.transform.Find("ModeratorModerationPanel"), PanelAnimStyle.PopScale);
            AttachPanelAnimator(canvas.transform.Find("DocumentationPanel"), PanelAnimStyle.PopScale);
            AttachPanelAnimator(canvas.transform.Find("CantChangeModePanel"), PanelAnimStyle.PopScale);

            // Cleanups: remove button glows, refresh shadows, clear scroll viewports
            RemoveAllButtonGlows(canvas.transform);
            RefreshAllShadows(canvas.transform);
            CleanAllScrollViewports(canvas.transform);
            EnsureNonInteractiveRaycastsDisabled(canvas.transform);

            // 4. BIND UI REFERENCES
            SampleSceneUiBinder.BindSampleSceneUi(canvas, scene);

            // 5. GUARANTEE INACTIVE PANELS ARE SAVED WITH active = false
            SetPanelActive(canvas.transform.Find("PauseMenuRoot"), false);
            SetPanelActive(canvas.transform.Find("RunnerPauseMenuRoot"), false);
            SetPanelActive(canvas.transform.Find("HostModerationPanel") ?? FindDeepChild(canvas.transform, "HostModerationPanel"), false);
            SetPanelActive(canvas.transform.Find("BannedPlayersPanel") ?? FindDeepChild(canvas.transform, "BannedPlayersPanel"), false);
            SetPanelActive(canvas.transform.Find("ModeratorModerationPanel"), false);
            SetPanelActive(canvas.transform.Find("DocumentationPanel") ?? FindDeepChild(canvas.transform, "DocumentationPanel"), false);
            SetPanelActive(canvas.transform.Find("DocPanel") ?? FindDeepChild(canvas.transform, "DocPanel"), false);
            SetPanelActive(canvas.transform.Find("CantChangeModePanel"), false);
            SetPanelActive(canvas.transform.Find("KaplaoUiToastRoot"), false);
            SetPanelActive(canvas.transform.Find("SoundPickerPanel") ?? FindDeepChild(canvas.transform, "SoundPickerPanel"), false);
            SetPanelActive(canvas.transform.Find("TexturePickerPanel") ?? FindDeepChild(canvas.transform, "TexturePickerPanel"), false);
            SetPanelActive(canvas.transform.Find("PngImportPanel") ?? FindDeepChild(canvas.transform, "PngImportPanel"), false);
            SetPanelActive(canvas.transform.Find("TextureImportPanel") ?? FindDeepChild(canvas.transform, "TextureImportPanel"), false);
            SetPanelActive(canvas.transform.Find("SoundImportPanel") ?? FindDeepChild(canvas.transform, "SoundImportPanel"), false);
            SetPanelActive(canvas.transform.Find("PromoteRunnerPanel") ?? FindDeepChild(canvas.transform, "PromoteRunnerPanel"), false);
            SetPanelActive(canvas.transform.Find("SelectionSettingsPanel") ?? FindDeepChild(canvas.transform, "SelectionSettingsPanel"), false);
            SetPanelActive(canvas.transform.Find("LevelSettingsPanel") ?? FindDeepChild(canvas.transform, "LevelSettingsPanel"), false);

            if (createMode != null)
            {
                SetPanelActive(createMode.Find("SelectionToolbar"), false);
                SetPanelActive(createMode.Find("SettingsPanel"), false);
                SetPanelActive(createMode.Find("CreateSettingsPanel"), false);
                SetPanelActive(createMode.Find("SetGroupPanel"), false);
                SetPanelActive(createMode.Find("TileColorPanel"), false);
                SetPanelActive(createMode.Find("ParticleEditorPanel"), false);
                SetPanelActive(createMode.Find("KeyframeEditorPanel"), false);
                SetPanelActive(createMode.Find("ExecutorEditorPanel"), false);
            }

            CenterAllButtonPivots(canvas.transform);
            FixNestedButtonsAndScales(canvas.transform);

            EditorSceneManager.MarkSceneDirty(scene);
            EditorSceneManager.SaveScene(scene);
            Debug.Log("[Kaplao] SampleScene UI upgrade complete and saved.");
        }

        static void EnsureRuntimeSkin(Canvas canvas)
        {
            if (canvas == null) return;
            if (canvas.GetComponent<KaplaoUiRuntimeSkin>() == null)
                canvas.gameObject.AddComponent<KaplaoUiRuntimeSkin>();
        }

        static void EnsureToast(Canvas canvas)
        {
            if (canvas == null) return;
            KaplaoUiToast existing = canvas.GetComponentInChildren<KaplaoUiToast>(true);
            if (existing != null)
            {
                existing.gameObject.SetActive(false);
                return;
            }

            GameObject root = new GameObject("KaplaoUiToastRoot", typeof(RectTransform));
            root.transform.SetParent(canvas.transform, false);
            root.AddComponent<KaplaoUiToast>();
            root.SetActive(false);
        }

        static void EnsureMenuAtmosphere(Canvas canvas)
        {
            if (canvas == null) return;
            Transform existing = canvas.transform.Find("MenuAtmosphereLayer");
            if (existing == null)
            {
                GameObject go = new GameObject("MenuAtmosphereLayer", typeof(RectTransform));
                go.transform.SetParent(canvas.transform, false);
                go.transform.SetAsFirstSibling();
                RectTransform rt = go.GetComponent<RectTransform>();
                rt.anchorMin = Vector2.zero;
                rt.anchorMax = Vector2.one;
                rt.offsetMin = Vector2.zero;
                rt.offsetMax = Vector2.zero;
                go.AddComponent<KaplaoMenuBackgroundFx>();
            }
        }

        static void EnsureProfileBadge(Transform mainPanel)
        {
            if (mainPanel == null) return;
            Transform existing = mainPanel.Find("ProfileBadge");
            KaplaoProfileBadgeUi badgeUi = null;
            if (existing == null)
            {
                GameObject badgeObj = new GameObject("ProfileBadge", typeof(RectTransform));
                badgeObj.transform.SetParent(mainPanel, false);
                badgeUi = badgeObj.AddComponent<KaplaoProfileBadgeUi>();
            }
            else
            {
                badgeUi = existing.GetComponent<KaplaoProfileBadgeUi>() ?? existing.gameObject.AddComponent<KaplaoProfileBadgeUi>();
            }

            if (badgeUi != null)
            {
                badgeUi.EnsureVisualHierarchy();
            }
        }

        static void EnsureShopUi(Canvas canvas, Transform mainPanel)
        {
            if (canvas == null || mainPanel == null)
                return;

            if (canvas.GetComponent<KaplaoShopUi>() == null)
                canvas.gameObject.AddComponent<KaplaoShopUi>();

            // ShopButton (placed into MainMenuButtonsGroup during PolishMainMenuPanels)
            Transform group = mainPanel.Find("MainMenuButtonsGroup");
            Transform shopBtnT = (group != null ? group.Find("ShopButton") : null) ?? mainPanel.Find("ShopButton");
            if (shopBtnT == null)
            {
                GameObject btnObj = new GameObject("ShopButton", typeof(RectTransform), typeof(Image), typeof(Button));
                btnObj.transform.SetParent(group != null ? group : mainPanel, false);
                GameObject txtObj = new GameObject("Text", typeof(RectTransform), typeof(TextMeshProUGUI));
                txtObj.transform.SetParent(btnObj.transform, false);
                TextMeshProUGUI tmp = txtObj.GetComponent<TextMeshProUGUI>();
                tmp.text = "Shop & Rewards";
                tmp.alignment = TextAlignmentOptions.Center;
                tmp.color = Color.white;
                tmp.raycastTarget = false;
            }
            else
            {
                TextMeshProUGUI tmp = shopBtnT.GetComponentInChildren<TextMeshProUGUI>(true);
                if (tmp != null && string.IsNullOrWhiteSpace(tmp.text))
                    tmp.text = "Shop & Rewards";
            }

            // ShopPanel
            Transform existingPanel = canvas.transform.Find("ShopPanel");
            if (existingPanel != null)
            {
                Transform existingTabsRow = existingPanel.Find("TabsRow");
                if (existingTabsRow != null && existingTabsRow.Find("TabMarketButton") == null)
                {
                    Button mktBtn = CreateEditorButton(
                        existingTabsRow,
                        "TabMarketButton",
                        "Marketplace",
                        Vector2.zero,
                        new Vector2(180f, 40f),
                        new Vector2(0.5f, 0.5f));
                    TextMeshProUGUI refTmp = existingTabsRow.Find("TabShopButton/Text")?.GetComponent<TextMeshProUGUI>() ??
                                             existingPanel.Find("Header/BalancePill/BalanceText")?.GetComponent<TextMeshProUGUI>() ??
                                             canvas.GetComponentInChildren<TextMeshProUGUI>(true);
                    TextMeshProUGUI mktTmp = mktBtn.transform.Find("Text")?.GetComponent<TextMeshProUGUI>();
                    if (refTmp != null && refTmp.font != null && mktTmp != null)
                        mktTmp.font = refTmp.font;
                }
                TMP_FontAsset unifiedFont = ResolveUnifiedMenuFont(canvas);
                if (unifiedFont != null)
                {
                    if (shopBtnT != null) ApplyFontRecursive(shopBtnT, unifiedFont);
                    ApplyFontRecursive(existingPanel, unifiedFont);
                }
                MainMenuSceneUiBinder.EnsureShopLocalizedLabels(canvas.transform, canvas.gameObject.scene);
                return;
            }

            GameObject panel = new GameObject("ShopPanel", typeof(RectTransform), typeof(Image));
            panel.transform.SetParent(canvas.transform, false);
            RectTransform pRt = panel.GetComponent<RectTransform>();
            pRt.anchorMin = new Vector2(0.5f, 0.5f);
            pRt.anchorMax = new Vector2(0.5f, 0.5f);
            pRt.pivot = new Vector2(0.5f, 0.5f);
            pRt.anchoredPosition = Vector2.zero;
            pRt.sizeDelta = new Vector2(820f, 650f);

            // Header
            GameObject header = new GameObject("Header", typeof(RectTransform));
            header.transform.SetParent(panel.transform, false);
            RectTransform hRt = header.GetComponent<RectTransform>();
            hRt.anchorMin = new Vector2(0f, 1f);
            hRt.anchorMax = new Vector2(1f, 1f);
            hRt.pivot = new Vector2(0.5f, 1f);
            hRt.offsetMin = new Vector2(24f, -64f);
            hRt.offsetMax = new Vector2(-24f, -14f);

            CreateEditorTmp(header.transform, "Title", "KapCoins Shop", 24f, FontStyles.Bold,
                new Vector2(0f, 0f), new Vector2(0.45f, 1f), Vector2.zero, Vector2.zero, TextAlignmentOptions.MidlineLeft);

            GameObject pill = new GameObject("BalancePill", typeof(RectTransform), typeof(Image));
            pill.transform.SetParent(header.transform, false);
            RectTransform pillRt = pill.GetComponent<RectTransform>();
            pillRt.anchorMin = new Vector2(1f, 0.5f);
            pillRt.anchorMax = new Vector2(1f, 0.5f);
            pillRt.pivot = new Vector2(1f, 0.5f);
            pillRt.anchoredPosition = new Vector2(-216f, 0f);
            pillRt.sizeDelta = new Vector2(146f, 34f);

            TextMeshProUGUI balTxt = CreateEditorTmp(pill.transform, "BalanceText", "0 KC", 14f, FontStyles.Bold,
                Vector2.zero, Vector2.one, new Vector2(10f, 0f), new Vector2(-10f, 0f), TextAlignmentOptions.Center);
            balTxt.color = KaplaoUiTheme.TokenTextOnAccent;

            CreateEditorButton(header.transform, "RefreshButton", "Refresh", new Vector2(-108f, 0f), new Vector2(96f, 34f), new Vector2(1f, 0.5f));
            CreateEditorButton(header.transform, "CloseButton", "Close", new Vector2(0f, 0f), new Vector2(96f, 34f), new Vector2(1f, 0.5f));

            // TabsRow
            GameObject tabsRow = new GameObject("TabsRow", typeof(RectTransform), typeof(HorizontalLayoutGroup));
            tabsRow.transform.SetParent(panel.transform, false);
            RectTransform trRt = tabsRow.GetComponent<RectTransform>();
            trRt.anchorMin = new Vector2(0f, 1f);
            trRt.anchorMax = new Vector2(1f, 1f);
            trRt.pivot = new Vector2(0.5f, 1f);
            trRt.offsetMin = new Vector2(24f, -114f);
            trRt.offsetMax = new Vector2(-24f, -72f);

            HorizontalLayoutGroup thlg = tabsRow.GetComponent<HorizontalLayoutGroup>();
            thlg.spacing = 10f;
            thlg.childAlignment = TextAnchor.MiddleCenter;
            thlg.childControlWidth = true;
            thlg.childControlHeight = true;
            thlg.childForceExpandWidth = true;
            thlg.childForceExpandHeight = true;

            CreateEditorButton(tabsRow.transform, "TabShopButton", "Shop", Vector2.zero, new Vector2(180f, 40f), new Vector2(0.5f, 0.5f));
            CreateEditorButton(tabsRow.transform, "TabInventoryButton", "Inventory", Vector2.zero, new Vector2(180f, 40f), new Vector2(0.5f, 0.5f));
            CreateEditorButton(tabsRow.transform, "TabRewardsButton", "Rewards", Vector2.zero, new Vector2(180f, 40f), new Vector2(0.5f, 0.5f));
            CreateEditorButton(tabsRow.transform, "TabMarketButton", "Marketplace", Vector2.zero, new Vector2(180f, 40f), new Vector2(0.5f, 0.5f));

            // ShopScrollView
            GameObject svObj = new GameObject("ShopScrollView", typeof(RectTransform), typeof(Image), typeof(ScrollRect));
            svObj.transform.SetParent(panel.transform, false);
            RectTransform svRt = svObj.GetComponent<RectTransform>();
            svRt.anchorMin = new Vector2(0f, 0f);
            svRt.anchorMax = new Vector2(1f, 1f);
            svRt.offsetMin = new Vector2(24f, 44f);
            svRt.offsetMax = new Vector2(-24f, -124f);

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
            vlg.padding = new RectOffset(6, 6, 6, 6);
            vlg.childAlignment = TextAnchor.UpperCenter;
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
            sr.movementType = ScrollRect.MovementType.Elastic;
            sr.scrollSensitivity = 14f;

            // GuestNoticePanel
            GameObject guestPanel = new GameObject("GuestNoticePanel", typeof(RectTransform));
            guestPanel.transform.SetParent(panel.transform, false);
            RectTransform gRt = guestPanel.GetComponent<RectTransform>();
            gRt.anchorMin = new Vector2(0.5f, 0.5f);
            gRt.anchorMax = new Vector2(0.5f, 0.5f);
            gRt.pivot = new Vector2(0.5f, 0.5f);
            gRt.anchoredPosition = Vector2.zero;
            gRt.sizeDelta = new Vector2(560f, 220f);

            TextMeshProUGUI guestMsg = CreateEditorTmp(
                guestPanel.transform,
                "GuestMessage",
                "Sign in to your Kaplao account in Settings to use KapCoins and the Shop",
                16f,
                FontStyles.Normal,
                new Vector2(0f, 0.42f),
                new Vector2(1f, 1f),
                new Vector2(20f, 0f),
                new Vector2(-20f, -10f),
                TextAlignmentOptions.Center);
            guestMsg.textWrappingMode = TextWrappingModes.Normal;

            CreateEditorButton(guestPanel.transform, "SignInButton", "Sign in", new Vector2(0f, -45f), new Vector2(200f, 44f), new Vector2(0.5f, 0.5f));
            guestPanel.SetActive(false);

            // StatusLabel
            TextMeshProUGUI st = CreateEditorTmp(
                panel.transform,
                "StatusLabel",
                string.Empty,
                12f,
                FontStyles.Normal,
                new Vector2(0f, 0f),
                new Vector2(1f, 0f),
                new Vector2(24f, 10f),
                new Vector2(-24f, 36f),
                TextAlignmentOptions.Center);
            st.color = KaplaoUiTheme.TokenTextMuted;

            panel.SetActive(false);
            MainMenuSceneUiBinder.EnsureShopLocalizedLabels(canvas.transform, canvas.gameObject.scene);
        }

        static TextMeshProUGUI CreateEditorTmp(
            Transform parent,
            string name,
            string text,
            float fontSize,
            FontStyles style,
            Vector2 anchorMin,
            Vector2 anchorMax,
            Vector2 offsetMin,
            Vector2 offsetMax,
            TextAlignmentOptions alignment)
        {
            GameObject obj = new GameObject(name, typeof(RectTransform), typeof(TextMeshProUGUI));
            obj.transform.SetParent(parent, false);
            RectTransform rt = obj.GetComponent<RectTransform>();
            rt.anchorMin = anchorMin;
            rt.anchorMax = anchorMax;
            rt.offsetMin = offsetMin;
            rt.offsetMax = offsetMax;

            TextMeshProUGUI tmp = obj.GetComponent<TextMeshProUGUI>();
            tmp.text = text;
            tmp.fontSize = fontSize;
            tmp.fontStyle = style;
            tmp.color = KaplaoUiTheme.TokenTextPrimary;
            tmp.alignment = alignment;
            tmp.raycastTarget = false;
            return tmp;
        }

        static Button CreateEditorButton(
            Transform parent,
            string name,
            string text,
            Vector2 anchoredPos,
            Vector2 size,
            Vector2 anchorPivot)
        {
            GameObject btnObj = new GameObject(name, typeof(RectTransform), typeof(Image), typeof(Button));
            btnObj.transform.SetParent(parent, false);
            RectTransform rt = btnObj.GetComponent<RectTransform>();
            rt.anchorMin = anchorPivot;
            rt.anchorMax = anchorPivot;
            rt.pivot = anchorPivot;
            rt.anchoredPosition = anchoredPos;
            rt.sizeDelta = size;

            CreateEditorTmp(btnObj.transform, "Text", text, 14f, FontStyles.Bold,
                Vector2.zero, Vector2.one, new Vector2(8f, 0f), new Vector2(-8f, 0f), TextAlignmentOptions.Center);

            return btnObj.GetComponent<Button>();
        }

        static void EnsureHudComponents(Canvas canvas)
        {
            if (canvas == null) return;

            NetworkPingDisplay ping = canvas.GetComponentInChildren<NetworkPingDisplay>(true);
            if (ping == null)
            {
                canvas.gameObject.AddComponent<NetworkPingDisplay>();
            }

            KaplaoDataFetchHud fetchHud = canvas.GetComponentInChildren<KaplaoDataFetchHud>(true);
            if (fetchHud == null)
            {
                Transform existing = canvas.transform.Find("KaplaoDataFetchHud");
                GameObject hudObj = existing != null ? existing.gameObject : new GameObject("KaplaoDataFetchHud");
                hudObj.transform.SetParent(canvas.transform, false);
                fetchHud = hudObj.AddComponent<KaplaoDataFetchHud>();
            }
            fetchHud.EnsureVisualHierarchy();

            // Remove KaplaoModeBannerHud and any banner object (banner is no longer used)
            KaplaoModeBannerHud[] banners = canvas.GetComponentsInChildren<KaplaoModeBannerHud>(true);
            for (int i = 0; i < banners.Length; i++)
            {
                if (banners[i] != null)
                    UnityEngine.Object.DestroyImmediate(banners[i]);
            }

            Transform bannerObj = canvas.transform.Find("KaplaoModeBanner");
            if (bannerObj != null)
            {
                UnityEngine.Object.DestroyImmediate(bannerObj.gameObject);
            }
        }

        static void AttachPanelAnimator(Transform t, PanelAnimStyle style)
        {
            if (t == null) return;
            KaplaoPanelAnimator anim = t.GetComponent<KaplaoPanelAnimator>();
            if (anim == null)
                anim = t.gameObject.AddComponent<KaplaoPanelAnimator>();
            anim.Style = style;
            anim.Duration = 0.14f;
        }

        #region MainMenu Polish

        static void PolishMainMenuPanels(Canvas canvas)
        {
            Transform root = canvas.transform;

            // 1. MainPanel
            Transform mainPanel = root.Find("MainPanel");
            if (mainPanel != null)
            {
                StripRobloxStyleRectAndResetScale(mainPanel);

                // Group buttons in MainMenuButtonsGroup
                Transform group = mainPanel.Find("MainMenuButtonsGroup");
                if (group == null)
                {
                    GameObject groupObj = new GameObject("MainMenuButtonsGroup", typeof(RectTransform));
                    groupObj.transform.SetParent(mainPanel, false);
                    group = groupObj.transform;
                }

                RectTransform grt = group.GetComponent<RectTransform>();
                grt.anchorMin = new Vector2(0.5f, 0.5f);
                grt.anchorMax = new Vector2(0.5f, 0.5f);
                grt.pivot = new Vector2(0.5f, 0.5f);
                grt.anchoredPosition = new Vector2(0f, -40f);
                grt.localScale = Vector3.one;

                // Solid Neo-Brutalist panel background (no glassmorphism/glow)
                KaplaoUiStyler.StylePanel(group.gameObject, true, false);
                if (group.TryGetComponent(out Image gImg))
                {
                    gImg.sprite = KaplaoUiSprites.Rect(4);
                    gImg.color = KaplaoUiTheme.TokenSurfacePanel;
                }

                VerticalLayoutGroup vlg = group.GetComponent<VerticalLayoutGroup>() ?? group.gameObject.AddComponent<VerticalLayoutGroup>();
                vlg.padding = new RectOffset(24, 24, 24, 24);
                vlg.spacing = 12f;
                vlg.childAlignment = TextAnchor.MiddleCenter;
                vlg.childControlWidth = true;
                vlg.childControlHeight = true;
                vlg.childForceExpandWidth = false;
                vlg.childForceExpandHeight = false;

                ContentSizeFitter csf = group.GetComponent<ContentSizeFitter>() ?? group.gameObject.AddComponent<ContentSizeFitter>();
                csf.horizontalFit = ContentSizeFitter.FitMode.PreferredSize;
                csf.verticalFit = ContentSizeFitter.FitMode.PreferredSize;

                // Reparent buttons into MainMenuButtonsGroup in order
                string[] buttonOrder = { "SinglePlayerButton", "NetworkGameButton", "BrowseLevelsButton", "ShopButton", "SettingsButton", "ExitButton" };
                for (int i = 0; i < buttonOrder.Length; i++)
                {
                    Transform btnT = mainPanel.Find(buttonOrder[i]) ?? group.Find(buttonOrder[i]);
                    if (btnT != null)
                    {
                        btnT.SetParent(group, false);
                        btnT.localScale = Vector3.one;
                        float btnH = (buttonOrder[i] == "ExitButton") ? 42f : 44f;
                        float fontS = (buttonOrder[i] == "SinglePlayerButton") ? 16f : 15f;
                        KaplaoButtonVariant variant = (buttonOrder[i] == "SinglePlayerButton") ? KaplaoButtonVariant.Primary :
                                                      (buttonOrder[i] == "ExitButton") ? KaplaoButtonVariant.Danger : KaplaoButtonVariant.Secondary;

                        StyleMenuButtonWithLayout(group, buttonOrder[i], variant, 280f, btnH);

                        TMP_FontAsset menuFont = ResolveUnifiedMenuFont(canvas);
                        var tmp = btnT.GetComponentInChildren<TextMeshProUGUI>(true);
                        if (tmp != null)
                        {
                            if (menuFont != null)
                                tmp.font = menuFont;
                            tmp.fontSize = fontS;
                            tmp.fontStyle = FontStyles.Bold;
                            tmp.enableAutoSizing = true;
                            tmp.fontSizeMin = 12f;
                            tmp.fontSizeMax = fontS;
                        }
                    }
                }

                // ProfileBadge
                Transform badge = mainPanel.Find("ProfileBadge");
                if (badge != null)
                {
                    badge.GetComponent<KaplaoProfileBadgeUi>()?.EnsureVisualHierarchy();
                    RectTransform brt = badge.GetComponent<RectTransform>();
                    brt.anchorMin = new Vector2(1f, 1f);
                    brt.anchorMax = new Vector2(1f, 1f);
                    brt.pivot = new Vector2(1f, 1f);
                    brt.anchoredPosition = new Vector2(-24f, -86f);
                    brt.localScale = Vector3.one;
                }
            }

            // 2. SinglePlayerPanel
            Transform singlePlayerPanel = root.Find("SinglePlayerPanel");
            if (singlePlayerPanel != null)
            {
                StripRobloxStyleRectAndResetScale(singlePlayerPanel);

                RectTransform srt = singlePlayerPanel.GetComponent<RectTransform>();
                srt.anchorMin = new Vector2(0.5f, 0.5f);
                srt.anchorMax = new Vector2(0.5f, 0.5f);
                srt.pivot = new Vector2(0.5f, 0.5f);
                srt.anchoredPosition = Vector2.zero;
                srt.sizeDelta = new Vector2(780f, 620f);
                srt.localScale = Vector3.one;

                KaplaoUiStyler.StylePanel(singlePlayerPanel.gameObject, true, false);

                Transform title = singlePlayerPanel.Find("Title");
                SetAnchored(title, new Vector2(0f, 260f), new Vector2(400f, 36f));
                if (title != null && title.TryGetComponent(out TextMeshProUGUI titleTmp))
                {
                    titleTmp.fontSize = 24f;
                    titleTmp.fontStyle = FontStyles.Bold;
                    titleTmp.color = KaplaoUiTheme.TokenTextPrimary;
                    titleTmp.alignment = TextAlignmentOptions.Center;
                    titleTmp.raycastTarget = false;
                }

                Transform title2 = singlePlayerPanel.Find("Title2");
                if (title2 != null)
                {
                    SetAnchored(title2, new Vector2(0f, 20f), new Vector2(500f, 40f));
                    if (title2.TryGetComponent(out TextMeshProUGUI t2Tmp))
                    {
                        t2Tmp.fontSize = 16f;
                        t2Tmp.color = KaplaoUiTheme.TokenTextMuted;
                        t2Tmp.alignment = TextAlignmentOptions.Center;
                        t2Tmp.raycastTarget = false;
                    }
                    title2.gameObject.SetActive(false);
                }

                Transform strayEmpty = singlePlayerPanel.Find("EmptyStateLabel");
                if (strayEmpty != null)
                    UnityEngine.Object.DestroyImmediate(strayEmpty.gameObject);

                Transform scrollView = singlePlayerPanel.Find("WorldScrollView");
                if (scrollView != null)
                {
                    RectTransform svRt = scrollView.GetComponent<RectTransform>();
                    svRt.anchorMin = new Vector2(0.5f, 0.5f);
                    svRt.anchorMax = new Vector2(0.5f, 0.5f);
                    svRt.pivot = new Vector2(0.5f, 0.5f);
                    svRt.anchoredPosition = new Vector2(0f, 30f);
                    svRt.sizeDelta = new Vector2(710f, 360f);
                    svRt.localScale = Vector3.one;

                    ScrollRect sr = scrollView.GetComponent<ScrollRect>();
                    if (sr != null)
                        KaplaoUiStyler.StyleScrollView(sr);
                    KaplaoUiStyler.EnsureChildBorder(scrollView, 0, 2, KaplaoUiTheme.TokenInkBorder);

                    Transform viewport = scrollView.Find("Viewport");
                    if (viewport != null)
                    {
                        EnsureRectMask2D(viewport.gameObject);
                        if (viewport.TryGetComponent(out Image vpImg))
                        {
                            vpImg.color = Color.clear;
                            vpImg.raycastTarget = false;
                        }

                        Transform content = viewport.Find("Content");
                        if (content != null)
                        {
                            VerticalLayoutGroup layout = content.GetComponent<VerticalLayoutGroup>() ?? content.gameObject.AddComponent<VerticalLayoutGroup>();
                            layout.spacing = 6f;
                            layout.padding = new RectOffset(6, 6, 6, 6);
                            layout.childAlignment = TextAnchor.UpperCenter;
                            layout.childControlWidth = true;
                            layout.childControlHeight = false;
                            layout.childForceExpandWidth = true;
                            layout.childForceExpandHeight = false;

                            ContentSizeFitter fitter = content.GetComponent<ContentSizeFitter>() ?? content.gameObject.AddComponent<ContentSizeFitter>();
                            fitter.verticalFit = ContentSizeFitter.FitMode.PreferredSize;
                            fitter.horizontalFit = ContentSizeFitter.FitMode.Unconstrained;
                        }
                    }

                    // Destroy EmptyStateLabel if it exists in WorldScrollView
                    Transform empty = scrollView.Find("EmptyStateLabel");
                    if (empty != null)
                        UnityEngine.Object.DestroyImmediate(empty.gameObject);
                }

                // WorldEntryTemplate
                Transform entryTemplate = singlePlayerPanel.Find("WorldScrollView/Viewport/Content/WorldEntryTemplate");
                if (entryTemplate != null)
                {
                    RectTransform ert = entryTemplate.GetComponent<RectTransform>();
                    ert.sizeDelta = new Vector2(0f, 68f);
                    ert.localScale = Vector3.one;

                    LayoutElement le = entryTemplate.GetComponent<LayoutElement>() ?? entryTemplate.gameObject.AddComponent<LayoutElement>();
                    le.preferredHeight = 68f;
                    le.minHeight = 68f;
                    le.flexibleWidth = 1f;

                    if (entryTemplate.GetComponent<WorldEntryView>() == null)
                        entryTemplate.gameObject.AddComponent<WorldEntryView>();

                    KaplaoUiStyler.StyleCardRow(entryTemplate.gameObject, forceReplaceSprite: true);
                    entryTemplate.gameObject.SetActive(false);

                    Transform titleTxt = entryTemplate.Find("Title");
                    if (titleTxt != null)
                    {
                        RectTransform trt = titleTxt.GetComponent<RectTransform>();
                        trt.anchorMin = new Vector2(0f, 0.45f);
                        trt.anchorMax = new Vector2(1f, 1f);
                        trt.offsetMin = new Vector2(18f, 0f);
                        trt.offsetMax = new Vector2(-18f, -4f);

                        if (titleTxt.TryGetComponent(out TextMeshProUGUI tmp))
                        {
                            tmp.fontSize = 16f;
                            tmp.fontStyle = FontStyles.Bold;
                            tmp.color = KaplaoUiTheme.TokenTextPrimary;
                            tmp.alignment = TextAlignmentOptions.MidlineLeft;
                            tmp.raycastTarget = false;
                        }
                    }

                    Transform subtitle = entryTemplate.Find("Subtitle");
                    if (subtitle != null)
                    {
                        RectTransform srt2 = subtitle.GetComponent<RectTransform>();
                        srt2.anchorMin = new Vector2(0f, 0f);
                        srt2.anchorMax = new Vector2(1f, 0.45f);
                        srt2.offsetMin = new Vector2(18f, 4f);
                        srt2.offsetMax = new Vector2(-18f, 0f);

                        if (subtitle.TryGetComponent(out TextMeshProUGUI subTmp))
                        {
                            subTmp.fontSize = 12f;
                            subTmp.color = KaplaoUiTheme.TokenTextMuted;
                            subTmp.alignment = TextAlignmentOptions.MidlineLeft;
                            subTmp.raycastTarget = false;
                        }
                    }
                }

                // WorldActionsBar
                Transform actionsBar = singlePlayerPanel.Find("WorldActionsBar");
                if (actionsBar != null)
                {
                    SetAnchored(actionsBar, new Vector2(0f, -195f), new Vector2(710f, 46f));
                    Image abImg = actionsBar.GetComponent<Image>();
                    if (abImg != null)
                        UnityEngine.Object.DestroyImmediate(abImg);

                    HorizontalLayoutGroup hlg = actionsBar.GetComponent<HorizontalLayoutGroup>() ?? actionsBar.gameObject.AddComponent<HorizontalLayoutGroup>();
                    hlg.spacing = 16f;
                    hlg.childAlignment = TextAnchor.MiddleCenter;
                    hlg.childControlWidth = true;
                    hlg.childControlHeight = true;
                    hlg.childForceExpandWidth = false;
                    hlg.childForceExpandHeight = false;

                    StyleMenuButtonWithLayout(actionsBar, "PlayButton", KaplaoButtonVariant.Success, 180f, 40f);
                    StyleMenuButtonWithLayout(actionsBar, "DeleteButton", KaplaoButtonVariant.Danger, 150f, 40f);
                }

                // BottomBar
                Transform bottomBar = singlePlayerPanel.Find("BottomBar");
                if (bottomBar == null)
                {
                    GameObject bbObj = new GameObject("BottomBar", typeof(RectTransform));
                    bbObj.transform.SetParent(singlePlayerPanel, false);
                    bottomBar = bbObj.transform;
                }

                SetAnchored(bottomBar, new Vector2(0f, -255f), new Vector2(710f, 48f));
                HorizontalLayoutGroup bhlg = bottomBar.GetComponent<HorizontalLayoutGroup>() ?? bottomBar.gameObject.AddComponent<HorizontalLayoutGroup>();
                bhlg.spacing = 16f;
                bhlg.childAlignment = TextAnchor.MiddleCenter;
                bhlg.childControlWidth = true;
                bhlg.childControlHeight = true;
                bhlg.childForceExpandWidth = false;
                bhlg.childForceExpandHeight = false;

                Transform createBtn = singlePlayerPanel.Find("CreateNewWorldButton") ?? bottomBar.Find("CreateNewWorldButton");
                if (createBtn != null)
                {
                    createBtn.SetParent(bottomBar, false);
                    createBtn.localScale = Vector3.one;
                    StyleMenuButtonWithLayout(bottomBar, "CreateNewWorldButton", KaplaoButtonVariant.Primary, 190f, 42f);
                }

                Transform openSavesBtn = singlePlayerPanel.Find("OpenSavesFolderButton") ?? bottomBar.Find("OpenSavesFolderButton");
                if (openSavesBtn != null)
                {
                    openSavesBtn.SetParent(bottomBar, false);
                    openSavesBtn.localScale = Vector3.one;
                    StyleMenuButtonWithLayout(bottomBar, "OpenSavesFolderButton", KaplaoButtonVariant.Secondary, 180f, 42f);
                }

                Transform backBtn = singlePlayerPanel.Find("BackButton") ?? bottomBar.Find("BackButton");
                if (backBtn != null)
                {
                    backBtn.SetParent(bottomBar, false);
                    backBtn.localScale = Vector3.one;
                    StyleMenuButtonWithLayout(bottomBar, "BackButton", KaplaoButtonVariant.Secondary, 130f, 42f);
                }
            }

            // 3. SettingsPanel
            Transform settingsPanel = root.Find("SettingsPanel");
            if (settingsPanel != null)
            {
                StripRobloxStyleRectAndResetScale(settingsPanel);

                RectTransform srt = settingsPanel.GetComponent<RectTransform>();
                srt.anchorMin = new Vector2(0.5f, 0.5f);
                srt.anchorMax = new Vector2(0.5f, 0.5f);
                srt.pivot = new Vector2(0.5f, 0.5f);
                srt.anchoredPosition = Vector2.zero;
                srt.sizeDelta = new Vector2(840f, 700f);
                srt.localScale = Vector3.one;

                KaplaoUiStyler.StylePanel(settingsPanel.gameObject, true, false);

                // Title
                Transform title = settingsPanel.Find("Title");
                SetAnchored(title, new Vector2(0f, 310f), new Vector2(400f, 36f));
                if (title != null && title.TryGetComponent(out TextMeshProUGUI titleTmp))
                {
                    titleTmp.fontSize = 24f;
                    titleTmp.fontStyle = FontStyles.Bold;
                    titleTmp.color = KaplaoUiTheme.TokenTextPrimary;
                    titleTmp.alignment = TextAlignmentOptions.Center;
                    titleTmp.raycastTarget = false;
                }

                // Section 1: Nickname & Account
                SetLabelAndControl(settingsPanel, "NicknameLabel", "NicknameInput", 255f, 36f);

                Transform accountEmail = settingsPanel.Find("AccountEmailLabel");
                SetAnchored(accountEmail, new Vector2(0f, 215f), new Vector2(500f, 22f));
                if (accountEmail != null && accountEmail.TryGetComponent(out TextMeshProUGUI emailTmp))
                {
                    emailTmp.fontSize = 12f;
                    emailTmp.alignment = TextAlignmentOptions.Center;
                    emailTmp.color = KaplaoUiTheme.TokenTextMuted;
                    emailTmp.raycastTarget = false;
                }

                SetAnchored(settingsPanel.Find("SignInButton"), new Vector2(0f, 175f), new Vector2(160f, 34f));
                SetAnchored(settingsPanel.Find("SignOutButton"), new Vector2(0f, 175f), new Vector2(160f, 34f));
                StyleButtonIfExists(settingsPanel, "SignInButton", KaplaoButtonVariant.Primary);
                StyleButtonIfExists(settingsPanel, "SignOutButton", KaplaoButtonVariant.Danger);

                // Section 2: Runner Skin
                Transform skinRow = settingsPanel.Find("SkinRow");
                Transform skinLabel = settingsPanel.Find("SkinLabel") ?? (skinRow != null ? skinRow.Find("SkinLabel") : null);
                if (skinLabel != null)
                {
                    if (skinLabel.parent != settingsPanel)
                        skinLabel.SetParent(settingsPanel, false);

                    Toggle accidentalToggle = skinLabel.GetComponent<Toggle>();
                    if (accidentalToggle != null) UnityEngine.Object.DestroyImmediate(accidentalToggle);
                    KaplaoSkinCardHover accidentalHover = skinLabel.GetComponent<KaplaoSkinCardHover>();
                    if (accidentalHover != null) UnityEngine.Object.DestroyImmediate(accidentalHover);
                    LayoutElement accidentalLe = skinLabel.GetComponent<LayoutElement>();
                    if (accidentalLe != null) UnityEngine.Object.DestroyImmediate(accidentalLe);
                    Image accidentalImg = skinLabel.GetComponent<Image>();
                    if (accidentalImg != null) UnityEngine.Object.DestroyImmediate(accidentalImg);
                    KaplaoUiStyler.DestroyChildIfExists(skinLabel, "UI_Border");
                    KaplaoUiStyler.DestroyChildIfExists(skinLabel, "Checkmark");
                    KaplaoUiStyler.DestroyChildIfExists(skinLabel, "Preview");

                    SetAnchored(skinLabel, new Vector2(0f, 152f), new Vector2(220f, 24f));
                    if (skinLabel.TryGetComponent(out TextMeshProUGUI skinLblTmp))
                    {
                        skinLblTmp.alignment = TextAlignmentOptions.Center;
                        skinLblTmp.fontSize = 14f;
                        skinLblTmp.fontStyle = FontStyles.Bold;
                        skinLblTmp.color = KaplaoUiTheme.TokenTextPrimary;
                        skinLblTmp.raycastTarget = false;
                    }
                }

                if (skinRow != null)
                {
                    SetAnchored(skinRow, new Vector2(0f, 108f), new Vector2(760f, 60f));
                    HorizontalLayoutGroup hlg = skinRow.GetComponent<HorizontalLayoutGroup>() ?? skinRow.gameObject.AddComponent<HorizontalLayoutGroup>();
                    hlg.spacing = 8f;
                    hlg.childAlignment = TextAnchor.MiddleCenter;
                    hlg.childControlWidth = true;
                    hlg.childControlHeight = true;
                    hlg.childForceExpandWidth = false;
                    hlg.childForceExpandHeight = false;

                    for (int i = 0; i < skinRow.childCount; i++)
                    {
                        Transform child = skinRow.GetChild(i);
                        RectTransform crt = child.GetComponent<RectTransform>();
                        if (crt != null)
                        {
                            crt.sizeDelta = new Vector2(52f, 52f);
                            crt.localScale = Vector3.one;
                        }

                        LayoutElement cle = child.GetComponent<LayoutElement>() ?? child.gameObject.AddComponent<LayoutElement>();
                        cle.preferredWidth = 52f;
                        cle.minWidth = 52f;
                        cle.preferredHeight = 52f;
                        cle.minHeight = 52f;

                        // Strip toggle animator or background switch components from skin previews
                        KaplaoUiToggleAnimator ta = child.GetComponent<KaplaoUiToggleAnimator>();
                        if (ta != null) UnityEngine.Object.DestroyImmediate(ta);

                        // Remove UI_BtnGlow and UI_TopGlow
                        Transform btnGlow = child.Find("UI_BtnGlow");
                        if (btnGlow != null) UnityEngine.Object.DestroyImmediate(btnGlow.gameObject);
                        Transform topGlow = child.Find("UI_TopGlow");
                        if (topGlow != null) UnityEngine.Object.DestroyImmediate(topGlow.gameObject);

                        // Card background
                        if (child.TryGetComponent(out Image bgImg))
                        {
                            bgImg.sprite = KaplaoUiSprites.Rect(2);
                            bgImg.type = Image.Type.Sliced;
                            bgImg.pixelsPerUnitMultiplier = 1f;
                            bgImg.color = KaplaoUiTheme.TokenBgVoid;
                        }

                        // Child Checkmark
                        Transform checkmark = child.Find("Checkmark");
                        if (checkmark != null && checkmark.TryGetComponent(out Image chkImg))
                        {
                            chkImg.sprite = KaplaoUiSprites.Rect(2);
                            chkImg.type = Image.Type.Sliced;
                            chkImg.pixelsPerUnitMultiplier = 1f;
                            chkImg.color = new Color(KaplaoUiTheme.TokenAccentPrimary.r, KaplaoUiTheme.TokenAccentPrimary.g, KaplaoUiTheme.TokenAccentPrimary.b, 0.25f);
                        }

                        // Random Preview
                        Transform preview = child.Find("Preview");
                        if (preview != null && preview.TryGetComponent(out Image prevImg))
                        {
                            if (child.name.Contains("Random") || child.name.Contains("Rnd"))
                            {
                                preview.gameObject.SetActive(false);
                            }
                            else if (prevImg.sprite == null)
                            {
                                prevImg.sprite = KaplaoUiSprites.Rect(2);
                                prevImg.type = Image.Type.Sliced;
                            }
                        }

                        KaplaoSkinCardHover hover = child.GetComponent<KaplaoSkinCardHover>();
                        if (hover == null)
                            hover = child.gameObject.AddComponent<KaplaoSkinCardHover>();
                        hover.EnsureBorder();
                    }
                }

                // Section 3: Audio & Language
                SetLabelAndControl(settingsPanel, "MusicPackLabel", "MusicPackDropdown", 55f, 34f);
                SetLabelAndControl(settingsPanel, "MusicVolumeLabel", "MusicVolumeSlider", 10f, 24f);
                SetLabelAndControl(settingsPanel, "SfxVolumeLabel", "SfxVolumeSlider", -35f, 24f);
                SetLabelAndControl(settingsPanel, "LanguageLabel", "LanguageDropdown", -80f, 34f);

                // Value badges on sliders
                Transform musicSlider = settingsPanel.Find("MusicVolumeSlider");
                if (musicSlider != null && musicSlider.GetComponent<KaplaoSliderValueBadge>() == null)
                    musicSlider.gameObject.AddComponent<KaplaoSliderValueBadge>();

                Transform sfxSlider = settingsPanel.Find("SfxVolumeSlider");
                if (sfxSlider != null && sfxSlider.GetComponent<KaplaoSliderValueBadge>() == null)
                    sfxSlider.gameObject.AddComponent<KaplaoSliderValueBadge>();

                // Warning
                Transform warning = settingsPanel.Find("Warning");
                if (warning != null)
                {
                    SetAnchored(warning, new Vector2(0f, -135f), new Vector2(600f, 24f));
                    if (warning.TryGetComponent(out TextMeshProUGUI warnTmp))
                    {
                        warnTmp.fontSize = 12f;
                        warnTmp.color = KaplaoUiTheme.RarityLegendary;
                        warnTmp.alignment = TextAlignmentOptions.Center;
                    }
                }

                // Section 4: Network
                SetLabelAndControl(settingsPanel, "NetworkLabel", "NetworkDropdown", -180f, 34f);
                SetLabelAndControl(settingsPanel, "TransportLabel", "TransportDropdown", -225f, 34f);
                SetLabelAndControl(settingsPanel, "PortLabel", "PortInput", -270f, 34f);

                // Footer BackButton (Secondary so SignInButton remains the single Primary CTA)
                SetAnchored(settingsPanel.Find("BackButton"), new Vector2(0f, -315f), new Vector2(240f, 44f));
                StyleButtonIfExists(settingsPanel, "BackButton", KaplaoButtonVariant.Secondary);
            }

            // 4. NetworkPanel
            Transform networkPanel = root.Find("NetworkPanel");
            if (networkPanel != null)
            {
                StripRobloxStyleRectAndResetScale(networkPanel);

                RectTransform nrt = networkPanel.GetComponent<RectTransform>();
                nrt.anchorMin = new Vector2(0.5f, 0.5f);
                nrt.anchorMax = new Vector2(0.5f, 0.5f);
                nrt.pivot = new Vector2(0.5f, 0.5f);
                nrt.anchoredPosition = Vector2.zero;
                nrt.sizeDelta = new Vector2(780f, 620f);
                nrt.localScale = Vector3.one;

                KaplaoUiStyler.StylePanel(networkPanel.gameObject, true, false);

                Transform title = networkPanel.Find("Title");
                SetAnchored(title, new Vector2(0f, 260f), new Vector2(400f, 36f));
                if (title != null && title.TryGetComponent(out TextMeshProUGUI titleTmp))
                {
                    titleTmp.fontSize = 24f;
                    titleTmp.fontStyle = FontStyles.Bold;
                    titleTmp.color = KaplaoUiTheme.TokenTextPrimary;
                    titleTmp.alignment = TextAlignmentOptions.Center;
                    titleTmp.raycastTarget = false;
                }

                Transform strayEmpty = networkPanel.Find("EmptyStateLabel");
                if (strayEmpty != null)
                    UnityEngine.Object.DestroyImmediate(strayEmpty.gameObject);

                Transform scrollView = networkPanel.Find("ServerScrollView");
                if (scrollView != null)
                {
                    RectTransform svRt = scrollView.GetComponent<RectTransform>();
                    svRt.anchorMin = new Vector2(0.5f, 0.5f);
                    svRt.anchorMax = new Vector2(0.5f, 0.5f);
                    svRt.pivot = new Vector2(0.5f, 0.5f);
                    svRt.anchoredPosition = new Vector2(0f, 40f);
                    svRt.sizeDelta = new Vector2(710f, 310f);
                    svRt.localScale = Vector3.one;

                    ScrollRect sr = scrollView.GetComponent<ScrollRect>();
                    if (sr != null)
                        KaplaoUiStyler.StyleScrollView(sr);
                    KaplaoUiStyler.EnsureChildBorder(scrollView, 0, 2, KaplaoUiTheme.TokenInkBorder);

                    Transform viewport = scrollView.Find("Viewport");
                    if (viewport != null)
                    {
                        EnsureRectMask2D(viewport.gameObject);
                        if (viewport.TryGetComponent(out Image vpImg))
                        {
                            vpImg.color = Color.clear;
                            vpImg.raycastTarget = false;
                        }

                        Transform content = viewport.Find("Content");
                        if (content != null)
                        {
                            VerticalLayoutGroup layout = content.GetComponent<VerticalLayoutGroup>() ?? content.gameObject.AddComponent<VerticalLayoutGroup>();
                            layout.spacing = 6f;
                            layout.padding = new RectOffset(6, 6, 6, 6);
                            layout.childAlignment = TextAnchor.UpperCenter;
                            layout.childControlWidth = true;
                            layout.childControlHeight = false;
                            layout.childForceExpandWidth = true;
                            layout.childForceExpandHeight = false;

                            ContentSizeFitter fitter = content.GetComponent<ContentSizeFitter>() ?? content.gameObject.AddComponent<ContentSizeFitter>();
                            fitter.verticalFit = ContentSizeFitter.FitMode.PreferredSize;
                            fitter.horizontalFit = ContentSizeFitter.FitMode.Unconstrained;
                        }
                    }

                    // Destroy EmptyStateLabel if it exists in ServerScrollView
                    Transform empty = scrollView.Find("EmptyStateLabel");
                    if (empty != null)
                        UnityEngine.Object.DestroyImmediate(empty.gameObject);
                }

                // ServerEntryTemplate
                Transform serverEntryTemplate = networkPanel.Find("ServerScrollView/Viewport/Content/ServerEntryTemplate");
                if (serverEntryTemplate != null)
                {
                    RectTransform sert = serverEntryTemplate.GetComponent<RectTransform>();
                    sert.sizeDelta = new Vector2(0f, 68f);
                    sert.localScale = Vector3.one;

                    LayoutElement sle = serverEntryTemplate.GetComponent<LayoutElement>() ?? serverEntryTemplate.gameObject.AddComponent<LayoutElement>();
                    sle.preferredHeight = 68f;
                    sle.minHeight = 68f;
                    sle.flexibleWidth = 1f;

                    KaplaoUiStyler.StyleCardRow(serverEntryTemplate.gameObject, forceReplaceSprite: true);
                    serverEntryTemplate.gameObject.SetActive(false);
                }

                // Direct IP row
                Transform ipInput = networkPanel.Find("IPInput") ?? networkPanel.Find("DirectIpInput") ?? networkPanel.Find("IpInput");
                if (ipInput != null)
                {
                    SetAnchored(ipInput, new Vector2(-102f, -142f), new Vector2(400f, 38f));
                    if (ipInput.TryGetComponent(out TMP_InputField inputField))
                        KaplaoUiStyler.StyleInputField(inputField);
                }

                Transform connectBtn = networkPanel.Find("ConnectDirectlyButton");
                if (connectBtn != null)
                {
                    SetAnchored(connectBtn, new Vector2(198f, -142f), new Vector2(180f, 38f));
                    StyleButtonIfExists(networkPanel, "ConnectDirectlyButton", KaplaoButtonVariant.Primary);
                }

                // Network status text
                Transform statusText = networkPanel.Find("NetworkStatusText") ?? networkPanel.Find("StatusText");
                if (statusText != null)
                {
                    SetAnchored(statusText, new Vector2(0f, -195f), new Vector2(600f, 26f));
                    if (statusText.TryGetComponent(out TextMeshProUGUI stTmp))
                    {
                        stTmp.fontSize = 12f;
                        stTmp.color = KaplaoUiTheme.TokenAccentPrimary;
                        stTmp.alignment = TextAlignmentOptions.Center;
                        stTmp.raycastTarget = false;
                    }
                }

                // Bottom buttons
                Transform refreshBtn = networkPanel.Find("RefreshButton") ?? networkPanel.Find("RefreshServersButton");
                if (refreshBtn != null)
                {
                    SetAnchored(refreshBtn, new Vector2(-110f, -246f), new Vector2(180f, 42f));
                    StyleButtonIfExists(networkPanel, refreshBtn.name, KaplaoButtonVariant.Secondary);
                }

                Transform backBtn = networkPanel.Find("BackButton");
                if (backBtn != null)
                {
                    SetAnchored(backBtn, new Vector2(110f, -246f), new Vector2(140f, 42f));
                    StyleButtonIfExists(networkPanel, "BackButton", KaplaoButtonVariant.Secondary);
                }
            }

            // 5. CreateWorldNamePanel
            Transform createWorldPanel = root.Find("CreateWorldNamePanel");
            if (createWorldPanel != null)
            {
                StripRobloxStyleRectAndResetScale(createWorldPanel);

                RectTransform cwnRt = createWorldPanel.GetComponent<RectTransform>();
                cwnRt.anchorMin = new Vector2(0.5f, 0.5f);
                cwnRt.anchorMax = new Vector2(0.5f, 0.5f);
                cwnRt.pivot = new Vector2(0.5f, 0.5f);
                cwnRt.anchoredPosition = Vector2.zero;
                cwnRt.sizeDelta = new Vector2(460f, 260f);
                cwnRt.localScale = Vector3.one;

                KaplaoUiStyler.StylePanel(createWorldPanel.gameObject, true, false);

                Transform title = createWorldPanel.Find("Title");
                SetAnchored(title, new Vector2(0f, 85f), new Vector2(400f, 36f));
                if (title != null && title.TryGetComponent(out TextMeshProUGUI titleTmp))
                {
                    titleTmp.fontSize = 24f;
                    titleTmp.fontStyle = FontStyles.Bold;
                    titleTmp.alignment = TextAlignmentOptions.Center;
                }

                Transform input = createWorldPanel.Find("WorldNameInput");
                SetAnchored(input, new Vector2(0f, 20f), new Vector2(380f, 42f));

                SetAnchored(createWorldPanel.Find("BackButton"), new Vector2(-95f, -65f), new Vector2(130f, 40f));
                SetAnchored(createWorldPanel.Find("ContinueButton"), new Vector2(95f, -65f), new Vector2(170f, 40f));

                StyleButtonIfExists(createWorldPanel, "ContinueButton", KaplaoButtonVariant.Primary);
                StyleButtonIfExists(createWorldPanel, "BackButton", KaplaoButtonVariant.Secondary);
            }

            // 6. NicknamePanel
            Transform nicknamePanel = root.Find("NicknamePanel");
            if (nicknamePanel != null)
            {
                StripRobloxStyleRectAndResetScale(nicknamePanel);

                RectTransform nnRt = nicknamePanel.GetComponent<RectTransform>();
                nnRt.anchorMin = new Vector2(0.5f, 0.5f);
                nnRt.anchorMax = new Vector2(0.5f, 0.5f);
                nnRt.pivot = new Vector2(0.5f, 0.5f);
                nnRt.anchoredPosition = Vector2.zero;
                nnRt.sizeDelta = new Vector2(460f, 260f);
                nnRt.localScale = Vector3.one;

                KaplaoUiStyler.StylePanel(nicknamePanel.gameObject, true, false);

                Transform title = nicknamePanel.Find("Title");
                SetAnchored(title, new Vector2(0f, 85f), new Vector2(400f, 36f));
                if (title != null && title.TryGetComponent(out TextMeshProUGUI titleTmp))
                {
                    titleTmp.fontSize = 24f;
                    titleTmp.fontStyle = FontStyles.Bold;
                    titleTmp.alignment = TextAlignmentOptions.Center;
                }

                Transform input = nicknamePanel.Find("NicknameInput");
                SetAnchored(input, new Vector2(0f, 20f), new Vector2(380f, 42f));

                SetAnchored(nicknamePanel.Find("BackButton"), new Vector2(-95f, -65f), new Vector2(130f, 40f));
                SetAnchored(nicknamePanel.Find("ContinueButton"), new Vector2(95f, -65f), new Vector2(170f, 40f));

                StyleButtonIfExists(nicknamePanel, "ContinueButton", KaplaoButtonVariant.Primary);
                StyleButtonIfExists(nicknamePanel, "BackButton", KaplaoButtonVariant.Secondary);
            }

            // 7. DeleteWorldConfirmPanel
            Transform deletePanel = root.Find("DeleteWorldConfirmPanel");
            if (deletePanel != null)
            {
                StripRobloxStyleRectAndResetScale(deletePanel);

                RectTransform dpRt = deletePanel.GetComponent<RectTransform>();
                dpRt.anchorMin = new Vector2(0f, 0f);
                dpRt.anchorMax = new Vector2(1f, 1f);
                dpRt.offsetMin = Vector2.zero;
                dpRt.offsetMax = Vector2.zero;
                dpRt.localScale = Vector3.one;

                Transform dialog = deletePanel.Find("DialogBox") ?? deletePanel;
                RectTransform dRt = dialog.GetComponent<RectTransform>();
                dRt.anchorMin = new Vector2(0.5f, 0.5f);
                dRt.anchorMax = new Vector2(0.5f, 0.5f);
                dRt.pivot = new Vector2(0.5f, 0.5f);
                dRt.anchoredPosition = Vector2.zero;
                dRt.sizeDelta = new Vector2(460f, 240f);
                dRt.localScale = Vector3.one;

                KaplaoUiStyler.StylePanel(dialog.gameObject, true, false);

                Transform title = dialog.Find("Title") ?? dialog.Find("Message");
                SetAnchored(title, new Vector2(0f, 50f), new Vector2(400f, 60f));
                if (title != null && title.TryGetComponent(out TextMeshProUGUI titleTmp))
                {
                    titleTmp.fontSize = 16f;
                    titleTmp.alignment = TextAlignmentOptions.Center;
                }

                SetAnchored(dialog.Find("CancelButton"), new Vector2(-85f, -55f), new Vector2(130f, 40f));
                SetAnchored(dialog.Find("ConfirmDeleteButton"), new Vector2(85f, -55f), new Vector2(160f, 40f));

                StyleButtonIfExists(dialog, "ConfirmDeleteButton", KaplaoButtonVariant.Danger);
                StyleButtonIfExists(dialog, "CancelButton", KaplaoButtonVariant.Secondary);
            }

            // 8. BrowseLevelsPanel
            Transform browsePanel = root.Find("BrowseLevelsPanel");
            if (browsePanel != null)
            {
                StripRobloxStyleRectAndResetScale(browsePanel);

                RectTransform bpRt = browsePanel.GetComponent<RectTransform>();
                bpRt.anchorMin = new Vector2(0.5f, 0.5f);
                bpRt.anchorMax = new Vector2(0.5f, 0.5f);
                bpRt.pivot = new Vector2(0.5f, 0.5f);
                bpRt.anchoredPosition = Vector2.zero;
                bpRt.sizeDelta = new Vector2(780f, 650f);
                bpRt.localScale = Vector3.one;
                KaplaoUiStyler.StylePanel(browsePanel.gameObject, true, false);

                Transform search = browsePanel.Find("BrowseSearchInput");
                if (search != null)
                {
                    RectTransform srt = search.GetComponent<RectTransform>();
                    srt.anchorMin = new Vector2(0.5f, 1f);
                    srt.anchorMax = new Vector2(0.5f, 1f);
                    srt.pivot = new Vector2(0.5f, 1f);
                    srt.anchoredPosition = new Vector2(0f, -58f);
                    srt.sizeDelta = new Vector2(700f, 40f);
                    srt.localScale = Vector3.one;
                }

                Transform browseScroll = browsePanel.Find("BrowseScroll");
                if (browseScroll != null)
                {
                    RectTransform bsRt = browseScroll.GetComponent<RectTransform>();
                    bsRt.anchorMin = new Vector2(0.5f, 0.5f);
                    bsRt.anchorMax = new Vector2(0.5f, 0.5f);
                    bsRt.pivot = new Vector2(0.5f, 0.5f);
                    bsRt.anchoredPosition = new Vector2(0f, 38f);
                    bsRt.sizeDelta = new Vector2(700f, 360f);
                    bsRt.localScale = Vector3.one;

                    ScrollRect sr = browseScroll.GetComponent<ScrollRect>();
                    if (sr != null)
                        KaplaoUiStyler.StyleScrollView(sr);
                    KaplaoUiStyler.EnsureChildBorder(browseScroll, 0, 2, KaplaoUiTheme.TokenInkBorder);

                    Transform viewport = browseScroll.Find("Viewport");
                    if (viewport != null)
                    {
                        EnsureRectMask2D(viewport.gameObject);
                        if (viewport.TryGetComponent(out Image vpImg))
                        {
                            vpImg.color = Color.clear;
                            vpImg.raycastTarget = false;
                        }
                    }

                    Transform content = browseScroll.Find("BrowseContent") ?? browseScroll.Find("Viewport/Content");
                    if (content != null)
                    {
                        GridLayoutGroup oldGrid = content.GetComponent<GridLayoutGroup>();
                        if (oldGrid != null) UnityEngine.Object.DestroyImmediate(oldGrid);

                        VerticalLayoutGroup vlg = content.GetComponent<VerticalLayoutGroup>() ?? content.gameObject.AddComponent<VerticalLayoutGroup>();
                        vlg.spacing = 6f;
                        vlg.padding = new RectOffset(6, 6, 6, 6);
                        vlg.childAlignment = TextAnchor.UpperCenter;
                        vlg.childControlWidth = true;
                        vlg.childControlHeight = false;
                        vlg.childForceExpandWidth = true;
                        vlg.childForceExpandHeight = false;

                        ContentSizeFitter csf = content.GetComponent<ContentSizeFitter>() ?? content.gameObject.AddComponent<ContentSizeFitter>();
                        csf.verticalFit = ContentSizeFitter.FitMode.PreferredSize;
                        csf.horizontalFit = ContentSizeFitter.FitMode.Unconstrained;

                        RectTransform cRt = content.GetComponent<RectTransform>();
                        cRt.anchorMin = new Vector2(0f, 1f);
                        cRt.anchorMax = new Vector2(1f, 1f);
                        cRt.pivot = new Vector2(0.5f, 1f);
                        cRt.offsetMin = Vector2.zero;
                        cRt.offsetMax = Vector2.zero;

                        Transform entryTemplate = content.Find("BrowseEntryTemplate");
                        if (entryTemplate != null)
                        {
                            RectTransform entryRt = entryTemplate.GetComponent<RectTransform>();
                            entryRt.sizeDelta = new Vector2(0f, 72f);
                            entryRt.localScale = Vector3.one;
                            LayoutElement entryLe = entryTemplate.GetComponent<LayoutElement>() ?? entryTemplate.gameObject.AddComponent<LayoutElement>();
                            entryLe.minHeight = 72f;
                            entryLe.preferredHeight = 72f;
                            entryLe.flexibleHeight = 0f;

                            KaplaoUiStyler.StyleCardRow(entryTemplate.gameObject, forceReplaceSprite: true);

                            Transform title = entryTemplate.Find("Title");
                            if (title != null && title.TryGetComponent(out TextMeshProUGUI titleTmp))
                            {
                                titleTmp.fontStyle = FontStyles.Bold;
                                titleTmp.fontSize = 16f;
                                titleTmp.color = KaplaoUiTheme.TokenTextPrimary;
                            }

                            Transform author = entryTemplate.Find("Author");
                            if (author != null && author.TryGetComponent(out TextMeshProUGUI authorTmp))
                            {
                                authorTmp.fontSize = 12f;
                                authorTmp.color = KaplaoUiTheme.TokenTextMuted;
                            }
                        }
                    }
                }

                SetAnchored(browsePanel.Find("BrowsePlayButton"), new Vector2(-160f, -182f), new Vector2(150f, 40f));
                SetAnchored(browsePanel.Find("BrowseCopyButton"), new Vector2(0f, -182f), new Vector2(150f, 40f));
                SetAnchored(browsePanel.Find("BrowseBackButton"), new Vector2(160f, -182f), new Vector2(130f, 40f));

                Transform progressRoot = browsePanel.Find("BrowseProgressRoot");
                if (progressRoot != null)
                {
                    progressRoot.gameObject.SetActive(false);
                    SetAnchored(progressRoot, new Vector2(0f, -234f), new Vector2(520f, 26f));

                    if (progressRoot.TryGetComponent(out Image prTrack))
                    {
                        prTrack.sprite = KaplaoUiSprites.Rect(0);
                        prTrack.type = Image.Type.Sliced;
                        prTrack.color = KaplaoUiTheme.TokenBgVoid;
                    }

                    Transform fillArea = progressRoot.Find("Fill Area") ?? progressRoot.Find("FillArea");
                    Transform fill = fillArea != null ? fillArea.Find("Fill") : progressRoot.Find("Fill");
                    if (fill != null && fill.TryGetComponent(out Image fillImg))
                    {
                        fillImg.sprite = KaplaoUiSprites.Rect(0);
                        fillImg.type = Image.Type.Sliced;
                        fillImg.color = KaplaoUiTheme.TokenAccentPrimary;
                    }

                    Transform pct = progressRoot.Find("BrowseProgressLabel") ?? progressRoot.Find("ProgressLabel");
                    if (pct != null)
                    {
                        RectTransform pctRt = pct.GetComponent<RectTransform>();
                        pctRt.anchorMin = Vector2.zero;
                        pctRt.anchorMax = Vector2.one;
                        pctRt.offsetMin = Vector2.zero;
                        pctRt.offsetMax = Vector2.zero;
                        if (pct.TryGetComponent(out TextMeshProUGUI pctTmp))
                        {
                            pctTmp.fontSize = 12f;
                            pctTmp.fontStyle = FontStyles.Bold;
                            pctTmp.color = KaplaoUiTheme.TokenTextPrimary;
                            pctTmp.alignment = TextAlignmentOptions.Center;
                            pctTmp.raycastTarget = false;
                        }
                    }
                }

                SetAnchored(browsePanel.Find("BrowseDeleteFromServersButton"), new Vector2(0f, -282f), new Vector2(220f, 36f));

                Transform statusLbl = browsePanel.Find("BrowseStatusLabel") ?? browsePanel.Find("StatusLabel");
                if (statusLbl != null)
                {
                    SetAnchored(statusLbl, new Vector2(0f, -148f), new Vector2(600f, 24f));
                    if (statusLbl.TryGetComponent(out TextMeshProUGUI stmp))
                    {
                        stmp.fontSize = 12f;
                        stmp.color = KaplaoUiTheme.TokenTextMuted;
                        stmp.alignment = TextAlignmentOptions.Center;
                        stmp.raycastTarget = false;
                    }
                }

                StyleButtonIfExists(browsePanel, "BrowsePlayButton", KaplaoButtonVariant.Primary);
                StyleButtonIfExists(browsePanel, "BrowseCopyButton", KaplaoButtonVariant.Secondary);
                StyleButtonIfExists(browsePanel, "BrowseDeleteFromServersButton", KaplaoButtonVariant.Danger);
                StyleButtonIfExists(browsePanel, "BrowseBackButton", KaplaoButtonVariant.Secondary);

                Transform delConfirm = browsePanel.Find("BrowseDeleteConfirmPanel");
                if (delConfirm != null)
                {
                    StripRobloxStyleRectAndResetScale(delConfirm);
                    KaplaoUiStyler.StylePanel(delConfirm.gameObject, true, false);
                    StyleButtonIfExists(delConfirm, "BrowseDeleteConfirmButton", KaplaoButtonVariant.Danger);
                    StyleButtonIfExists(delConfirm, "BrowseDeleteCancelButton", KaplaoButtonVariant.Secondary);
                }

                Transform legacyDel = browsePanel.Find("DeletePanel");
                if (legacyDel != null)
                {
                    StripRobloxStyleRectAndResetScale(legacyDel);
                    KaplaoUiStyler.StylePanel(legacyDel.gameObject, true, false);
                    legacyDel.gameObject.SetActive(false);
                }
            }

            // 9. ShopPanel
            Transform shopPanel = root.Find("ShopPanel");
            if (shopPanel != null)
            {
                StripRobloxStyleRectAndResetScale(shopPanel);
                TMP_FontAsset menuFont = ResolveUnifiedMenuFont(canvas);
                if (menuFont != null)
                    ApplyFontRecursive(shopPanel, menuFont);

                RectTransform spRt = shopPanel.GetComponent<RectTransform>();
                spRt.anchorMin = new Vector2(0.5f, 0.5f);
                spRt.anchorMax = new Vector2(0.5f, 0.5f);
                spRt.pivot = new Vector2(0.5f, 0.5f);
                spRt.anchoredPosition = Vector2.zero;
                spRt.sizeDelta = new Vector2(820f, 650f);
                spRt.localScale = Vector3.one;

                KaplaoUiStyler.StylePanel(shopPanel.gameObject, true, false);

                Transform header = shopPanel.Find("Header");
                if (header != null)
                {
                    Transform shopTitle = header.Find("Title");
                    if (shopTitle != null && shopTitle.TryGetComponent(out TextMeshProUGUI stTmp))
                    {
                        stTmp.fontSize = 24f;
                        stTmp.fontStyle = FontStyles.Bold;
                        stTmp.color = KaplaoUiTheme.TokenTextPrimary;
                    }

                    Transform pill = header.Find("BalancePill");
                    if (pill != null)
                    {
                        if (pill.TryGetComponent(out Image pillImg))
                        {
                            pillImg.sprite = KaplaoUiSprites.Rect(0);
                            pillImg.type = Image.Type.Sliced;
                            pillImg.color = KaplaoUiTheme.TokenAccentPrimary;
                            pillImg.raycastTarget = false;
                        }
                        KaplaoUiStyler.EnsureChildBorder(pill, 0, 2, KaplaoUiTheme.TokenInkBorder);
                        Transform balTxt = pill.Find("BalanceText");
                        if (balTxt != null && balTxt.TryGetComponent(out TextMeshProUGUI balTmp))
                        {
                            balTmp.fontSize = 14f;
                            balTmp.fontStyle = FontStyles.Bold;
                            balTmp.color = KaplaoUiTheme.TokenTextOnAccent;
                        }
                    }
                    StyleButtonIfExists(header, "RefreshButton", KaplaoButtonVariant.Secondary);
                    StyleButtonIfExists(header, "CloseButton", KaplaoButtonVariant.Danger);
                }

                Transform tabsRow = shopPanel.Find("TabsRow");
                if (tabsRow != null)
                {
                    if (tabsRow.Find("TabMarketButton") == null)
                    {
                        Button mktBtn = CreateEditorButton(
                            tabsRow,
                            "TabMarketButton",
                            "Marketplace",
                            Vector2.zero,
                            new Vector2(180f, 40f),
                            new Vector2(0.5f, 0.5f));
                        if (menuFont != null)
                            ApplyFontRecursive(mktBtn.transform, menuFont);
                    }
                    StyleButtonIfExists(tabsRow, "TabShopButton", KaplaoButtonVariant.Primary);
                    StyleButtonIfExists(tabsRow, "TabInventoryButton", KaplaoButtonVariant.Secondary);
                    StyleButtonIfExists(tabsRow, "TabRewardsButton", KaplaoButtonVariant.Secondary);
                    StyleButtonIfExists(tabsRow, "TabMarketButton", KaplaoButtonVariant.Secondary);

                    string[] tabNames = { "TabShopButton", "TabInventoryButton", "TabRewardsButton", "TabMarketButton" };
                    for (int t = 0; t < tabNames.Length; t++)
                    {
                        Transform tabT = tabsRow.Find(tabNames[t]);
                        if (tabT != null)
                        {
                            TextMeshProUGUI tabTmp = tabT.GetComponentInChildren<TextMeshProUGUI>(true);
                            if (tabTmp != null)
                            {
                                tabTmp.fontSize = 15f;
                                tabTmp.fontSizeMin = 12f;
                                tabTmp.fontSizeMax = 15f;
                            }
                        }
                    }
                }

                Transform shopScroll = shopPanel.Find("ShopScrollView");
                if (shopScroll != null)
                {
                    if (shopScroll.TryGetComponent(out Image svBg))
                    {
                        svBg.sprite = KaplaoUiSprites.Rect(0);
                        svBg.type = Image.Type.Sliced;
                        svBg.color = KaplaoUiTheme.TokenBgVoid;
                    }
                    KaplaoUiStyler.EnsureChildBorder(shopScroll, 0, 2, KaplaoUiTheme.TokenInkBorder);
                    if (shopScroll.TryGetComponent(out ScrollRect sr))
                    {
                        KaplaoUiStyler.StyleScrollView(sr);
                        sr.scrollSensitivity = 14f;
                    }
                    Transform vp = shopScroll.Find("Viewport");
                    if (vp != null)
                    {
                        EnsureRectMask2D(vp.gameObject);
                        Transform content = vp.Find("Content");
                        if (content != null && content.TryGetComponent(out VerticalLayoutGroup contentVlg))
                        {
                            contentVlg.spacing = 6f;
                            contentVlg.padding = new RectOffset(6, 6, 6, 6);
                        }
                    }
                }

                Transform guestPanel = shopPanel.Find("GuestNoticePanel");
                if (guestPanel != null)
                {
                    StyleButtonIfExists(guestPanel, "SignInButton", KaplaoButtonVariant.Primary);
                }
            }
        }

        #endregion

        #region SampleScene Polish

        static void PolishSampleScenePauseMenu(Canvas canvas)
        {
            Transform pauseRoot = canvas.transform.Find("PauseMenuRoot");
            if (pauseRoot != null)
            {
                pauseRoot.gameObject.SetActive(false);

                Transform dim = pauseRoot.Find("DimBackground");
                if (dim != null && dim.TryGetComponent(out Image dimImg))
                    KaplaoUiStyler.StyleBackdrop(dimImg);

                Transform pausePanel = pauseRoot.Find("PauseMenuPanel");
                if (pausePanel != null)
                {
                    StripRobloxStyleRectAndResetScale(pausePanel);

                    // Reparent PublishLevelPanel if incorrectly nested
                    Transform nestedPublish = pausePanel.Find("PublishLevelPanel");
                    if (nestedPublish != null)
                        nestedPublish.SetParent(pauseRoot, false);

                    RectTransform prt = pausePanel.GetComponent<RectTransform>();
                    prt.anchorMin = new Vector2(0.5f, 0.5f);
                    prt.anchorMax = new Vector2(0.5f, 0.5f);
                    prt.pivot = new Vector2(0.5f, 0.5f);
                    prt.anchoredPosition = Vector2.zero;
                    prt.sizeDelta = new Vector2(340f, 340f);
                    prt.localScale = Vector3.one;

                    VerticalLayoutGroup vlg = pausePanel.GetComponent<VerticalLayoutGroup>() ?? pausePanel.gameObject.AddComponent<VerticalLayoutGroup>();
                    vlg.childAlignment = TextAnchor.UpperCenter;
                    vlg.childControlWidth = true;
                    vlg.childControlHeight = false;
                    vlg.childForceExpandWidth = true;
                    vlg.childForceExpandHeight = false;
                    vlg.spacing = 12f;
                    vlg.padding = new RectOffset(24, 24, 24, 24);

                    ContentSizeFitter csf = pausePanel.GetComponent<ContentSizeFitter>() ?? pausePanel.gameObject.AddComponent<ContentSizeFitter>();
                    csf.horizontalFit = ContentSizeFitter.FitMode.Unconstrained;
                    csf.verticalFit = ContentSizeFitter.FitMode.PreferredSize;

                    KaplaoUiStyler.StylePanel(pausePanel.gameObject, true, false);

                    // Ensure informative header with world name and LAN status tag
                    EnsurePauseHeader(pausePanel);

                    PauseMenuUI pauseUi = pauseRoot.GetComponent<PauseMenuUI>() ?? canvas.GetComponentInChildren<PauseMenuUI>(true);
                    if (pauseUi != null)
                    {
                        Transform wn = pausePanel.Find("PauseHeader/WorldName");
                        Transform sp = pausePanel.Find("PauseHeader/StatusPill/StatusText");
                        if (wn != null && sp != null)
                        {
                            SerializedObject pso = new SerializedObject(pauseUi);
                            SerializedProperty wnProp = pso.FindProperty("pauseWorldNameLabel");
                            SerializedProperty spProp = pso.FindProperty("pauseStatusPillLabel");
                            if (wnProp != null) wnProp.objectReferenceValue = wn.GetComponent<TextMeshProUGUI>();
                            if (spProp != null) spProp.objectReferenceValue = sp.GetComponent<TextMeshProUGUI>();
                            pso.ApplyModifiedProperties();
                        }
                    }

                    StyleMenuButtonWithLayout(pausePanel, "ResumeButton", KaplaoButtonVariant.Primary, 280f, 42f);
                    StyleMenuButtonWithLayout(pausePanel, "SettingsButton", KaplaoButtonVariant.Secondary, 280f, 42f);
                    StyleMenuButtonWithLayout(pausePanel, "HostSettingsButton", KaplaoButtonVariant.Secondary, 280f, 42f);
                    StyleMenuButtonWithLayout(pausePanel, "ModerationButton", KaplaoButtonVariant.Secondary, 280f, 42f);
                    StyleMenuButtonWithLayout(pausePanel, "SaveButton", KaplaoButtonVariant.Success, 280f, 42f);
                    StyleMenuButtonWithLayout(pausePanel, "SaveAndExitButton", KaplaoButtonVariant.Success, 280f, 42f);
                    StyleMenuButtonWithLayout(pausePanel, "OpenToLanButton", KaplaoButtonVariant.Secondary, 280f, 42f);
                    StyleMenuButtonWithLayout(pausePanel, "PublishButton", KaplaoButtonVariant.Secondary, 280f, 42f);
                    StyleMenuButtonWithLayout(pausePanel, "ExitButton", KaplaoButtonVariant.Danger, 280f, 42f);
                }

                Transform saveSuccess = pauseRoot.Find("SaveSuccessPanel");
                if (saveSuccess != null)
                {
                    KaplaoUiStyler.StylePanel(saveSuccess.gameObject, true, false);
                    StyleButtonIfExists(saveSuccess, "CloseButton", KaplaoButtonVariant.Secondary);
                }

                Transform exitConfirm = pauseRoot.Find("ExitWithoutSavePanel");
                if (exitConfirm != null)
                {
                    StripRobloxStyleRectAndResetScale(exitConfirm);
                    RectTransform ert = exitConfirm.GetComponent<RectTransform>();
                    if (ert != null)
                    {
                        ert.anchorMin = new Vector2(0.5f, 0.5f);
                        ert.anchorMax = new Vector2(0.5f, 0.5f);
                        ert.pivot = new Vector2(0.5f, 0.5f);
                        ert.anchoredPosition = Vector2.zero;
                        ert.sizeDelta = new Vector2(440f, 200f);
                        ert.localScale = Vector3.one;
                    }
                    KaplaoUiStyler.StylePanel(exitConfirm.gameObject, true, false);
                    SetAnchored(exitConfirm.Find("ConfirmExitButton"), new Vector2(-86f, -48f), new Vector2(150f, 40f));
                    SetAnchored(exitConfirm.Find("CancelButton"), new Vector2(86f, -48f), new Vector2(130f, 40f));
                    StyleButtonIfExists(exitConfirm, "ConfirmExitButton", KaplaoButtonVariant.Danger);
                    StyleButtonIfExists(exitConfirm, "CancelButton", KaplaoButtonVariant.Secondary);
                }

                Transform lanPanel = pauseRoot.Find("OpenToLanPanel");
                if (lanPanel != null)
                {
                    KaplaoUiStyler.StylePanel(lanPanel.gameObject, true, false);
                    StyleButtonIfExists(lanPanel, "ContinueButton", KaplaoButtonVariant.Primary);
                    StyleButtonIfExists(lanPanel, "CancelButton", KaplaoButtonVariant.Secondary);
                }

                Transform publishPanel = pauseRoot.Find("PublishLevelPanel");
                if (publishPanel != null)
                {
                    KaplaoUiStyler.StylePanel(publishPanel.gameObject, true, false);
                    StyleButtonIfExists(publishPanel, "PublishConfirmButton", KaplaoButtonVariant.Primary);
                    StyleButtonIfExists(publishPanel, "PublishCancelButton", KaplaoButtonVariant.Secondary);
                }
            }

            Transform runnerRoot = canvas.transform.Find("RunnerPauseMenuRoot");
            if (runnerRoot != null)
            {
                runnerRoot.gameObject.SetActive(false);

                Transform dim = runnerRoot.Find("DimBackground");
                if (dim != null && dim.TryGetComponent(out Image dimImg))
                    KaplaoUiStyler.StyleBackdrop(dimImg);

                Transform runnerPanel = runnerRoot.Find("RunnerPauseMenuPanel") ?? runnerRoot.Find("PauseMenuPanel");
                if (runnerPanel != null)
                {
                    StripRobloxStyleRectAndResetScale(runnerPanel);

                    RectTransform rrt = runnerPanel.GetComponent<RectTransform>();
                    rrt.anchorMin = new Vector2(0.5f, 0.5f);
                    rrt.anchorMax = new Vector2(0.5f, 0.5f);
                    rrt.pivot = new Vector2(0.5f, 0.5f);
                    rrt.anchoredPosition = Vector2.zero;
                    rrt.sizeDelta = new Vector2(340f, 340f);
                    rrt.localScale = Vector3.one;

                    VerticalLayoutGroup vlg = runnerPanel.GetComponent<VerticalLayoutGroup>() ?? runnerPanel.gameObject.AddComponent<VerticalLayoutGroup>();
                    vlg.childAlignment = TextAnchor.UpperCenter;
                    vlg.childControlWidth = true;
                    vlg.childControlHeight = false;
                    vlg.childForceExpandWidth = true;
                    vlg.childForceExpandHeight = false;
                    vlg.spacing = 12f;
                    vlg.padding = new RectOffset(24, 24, 24, 24);

                    ContentSizeFitter csf = runnerPanel.GetComponent<ContentSizeFitter>() ?? runnerPanel.gameObject.AddComponent<ContentSizeFitter>();
                    csf.horizontalFit = ContentSizeFitter.FitMode.Unconstrained;
                    csf.verticalFit = ContentSizeFitter.FitMode.PreferredSize;

                    KaplaoUiStyler.StylePanel(runnerPanel.gameObject, true, false);

                    StyleMenuButtonWithLayout(runnerPanel, "ResumeButton", KaplaoButtonVariant.Primary, 280f, 42f);
                    StyleMenuButtonWithLayout(runnerPanel, "ExitButton", KaplaoButtonVariant.Danger, 280f, 42f);
                }
            }
        }

        static void EnsurePauseHeader(Transform pausePanel)
        {
            if (pausePanel == null) return;

            // Remove legacy duplicate "Header" if it exists in PauseMenuPanel
            Transform oldHeader = pausePanel.Find("Header");
            if (oldHeader != null)
            {
                UnityEngine.Object.DestroyImmediate(oldHeader.gameObject);
            }

            Transform header = pausePanel.Find("PauseHeader");
            if (header == null)
            {
                GameObject headerObj = new GameObject("PauseHeader", typeof(RectTransform));
                headerObj.transform.SetParent(pausePanel, false);
                headerObj.transform.SetSiblingIndex(0);
                header = headerObj.transform;
            }

            RectTransform hrt = header.GetComponent<RectTransform>();
            hrt.sizeDelta = new Vector2(290f, 72f);
            hrt.localScale = Vector3.one;

            LayoutElement hle = header.GetComponent<LayoutElement>() ?? header.gameObject.AddComponent<LayoutElement>();
            hle.minHeight = 72f;
            hle.preferredHeight = 72f;
            hle.flexibleWidth = 1f;

            VerticalLayoutGroup vlg = header.GetComponent<VerticalLayoutGroup>() ?? header.gameObject.AddComponent<VerticalLayoutGroup>();
            vlg.spacing = 6f;
            vlg.padding = new RectOffset(4, 4, 2, 8);
            vlg.childAlignment = TextAnchor.MiddleCenter;
            vlg.childControlWidth = true;
            vlg.childControlHeight = true;
            vlg.childForceExpandWidth = true;
            vlg.childForceExpandHeight = false;

            // WorldName
            Transform oldWnl = header.Find("WorldNameLabel");
            if (oldWnl != null && header.Find("WorldName") == null)
                oldWnl.name = "WorldName";

            Transform wnl = header.Find("WorldName");
            if (wnl == null)
            {
                GameObject wnlObj = new GameObject("WorldName", typeof(RectTransform), typeof(TextMeshProUGUI));
                wnlObj.transform.SetParent(header, false);
                wnl = wnlObj.transform;
            }
            wnl.SetSiblingIndex(0);

            LayoutElement wnLe = wnl.GetComponent<LayoutElement>() ?? wnl.gameObject.AddComponent<LayoutElement>();
            wnLe.minHeight = 26f;
            wnLe.preferredHeight = 26f;
            wnLe.flexibleWidth = 1f;

            RectTransform wnRt = wnl.GetComponent<RectTransform>();
            wnRt.sizeDelta = new Vector2(280f, 26f);
            wnRt.localScale = Vector3.one;
            if (wnl.TryGetComponent(out TextMeshProUGUI wnTmp))
            {
                wnTmp.fontSize = 18f;
                wnTmp.fontStyle = FontStyles.Bold;
                wnTmp.color = KaplaoUiTheme.TokenTextPrimary;
                wnTmp.alignment = TextAlignmentOptions.Center;
                wnTmp.overflowMode = TextOverflowModes.Ellipsis;
                wnTmp.textWrappingMode = TextWrappingModes.NoWrap;
                wnTmp.raycastTarget = false;
                if (string.IsNullOrEmpty(wnTmp.text))
                    wnTmp.text = "World";
            }

            // StatusTag (sharp 0px rectangle, #111113 + 2px black border)
            Transform pill = header.Find("StatusPill");
            if (pill == null)
            {
                GameObject pillObj = new GameObject("StatusPill", typeof(RectTransform), typeof(Image));
                pillObj.transform.SetParent(header, false);
                pill = pillObj.transform;
            }
            pill.SetSiblingIndex(1);

            LayoutElement pillLe = pill.GetComponent<LayoutElement>() ?? pill.gameObject.AddComponent<LayoutElement>();
            pillLe.minWidth = 170f;
            pillLe.preferredWidth = 170f;
            pillLe.minHeight = 26f;
            pillLe.preferredHeight = 26f;
            pillLe.flexibleWidth = 0f;

            RectTransform pillRt = pill.GetComponent<RectTransform>();
            pillRt.sizeDelta = new Vector2(170f, 26f);
            pillRt.localScale = Vector3.one;

            if (pill.TryGetComponent(out Image pillImg))
            {
                pillImg.sprite = KaplaoUiSprites.Rect(0);
                pillImg.type = Image.Type.Sliced;
                pillImg.pixelsPerUnitMultiplier = 1f;
                pillImg.color = KaplaoUiTheme.TokenBgVoid;
            }

            KaplaoUiStyler.EnsureChildBorder(pill, 0, 2, KaplaoUiTheme.TokenInkBorder);

            // StatusText
            Transform oldSl = pill.Find("StatusLabel");
            if (oldSl != null && pill.Find("StatusText") == null)
                oldSl.name = "StatusText";

            Transform sl = pill.Find("StatusText");
            if (sl == null)
            {
                GameObject slObj = new GameObject("StatusText", typeof(RectTransform), typeof(TextMeshProUGUI));
                slObj.transform.SetParent(pill, false);
                sl = slObj.transform;
            }
            RectTransform slRt = sl.GetComponent<RectTransform>();
            slRt.anchorMin = Vector2.zero;
            slRt.anchorMax = Vector2.one;
            slRt.offsetMin = Vector2.zero;
            slRt.offsetMax = Vector2.zero;
            slRt.localScale = Vector3.one;
            if (sl.TryGetComponent(out TextMeshProUGUI slTmp))
            {
                slTmp.fontSize = 12f;
                slTmp.fontStyle = FontStyles.Bold;
                slTmp.color = KaplaoUiTheme.TokenAccentPrimary;
                slTmp.alignment = TextAlignmentOptions.Center;
                slTmp.raycastTarget = false;
                if (string.IsNullOrEmpty(slTmp.text))
                    slTmp.text = "Solo World";
            }
        }

        static void PolishSampleSceneModeration(Canvas canvas)
        {
            Transform hostPanel = canvas.transform.Find("PausePlayerListPanel") ?? canvas.transform.Find("HostModerationPanel");
            if (hostPanel != null)
            {
                KaplaoUiStyler.StylePanel(hostPanel.gameObject, true, false);
                StyleButtonIfExists(hostPanel, "ModerateChatButton", KaplaoButtonVariant.Primary);
            }

            Transform bannedPanel = canvas.transform.Find("BannedPlayersPanel") ?? FindDeepChild(canvas.transform, "BannedPlayersPanel");
            if (bannedPanel != null)
            {
                bannedPanel.SetParent(canvas.transform, false);
                StripRobloxStyleRectAndResetScale(bannedPanel);

                RectTransform bprt = bannedPanel.GetComponent<RectTransform>();
                bprt.anchorMin = new Vector2(0f, 0.5f);
                bprt.anchorMax = new Vector2(0f, 0.5f);
                bprt.pivot = new Vector2(0f, 0.5f);
                bprt.anchoredPosition = new Vector2(16f, 0f);
                bprt.sizeDelta = new Vector2(300f, 480f);
                bprt.localScale = Vector3.one;

                KaplaoUiStyler.StylePanel(bannedPanel.gameObject, true, false);
                if (bannedPanel.TryGetComponent(out Image bpImg))
                {
                    bpImg.sprite = KaplaoUiSprites.Rect(4);
                    bpImg.color = KaplaoUiTheme.TokenSurfacePanel;
                }

                Transform title = bannedPanel.Find("Title");
                if (title != null)
                {
                    RectTransform trt = title.GetComponent<RectTransform>();
                    if (trt != null)
                    {
                        trt.anchorMin = new Vector2(0f, 1f);
                        trt.anchorMax = new Vector2(1f, 1f);
                        trt.pivot = new Vector2(0.5f, 1f);
                        trt.anchoredPosition = new Vector2(0f, -14f);
                        trt.sizeDelta = new Vector2(-24f, 34f);
                        trt.localScale = Vector3.one;
                    }
                    if (title.TryGetComponent(out TextMeshProUGUI titleTmp))
                    {
                        titleTmp.fontSize = 24f;
                        titleTmp.fontStyle = FontStyles.Bold;
                        titleTmp.color = KaplaoUiTheme.TokenTextPrimary;
                        titleTmp.alignment = TextAlignmentOptions.Center;
                        titleTmp.raycastTarget = false;
                    }
                }

                Transform scroll = bannedPanel.Find("BannedScroll");
                if (scroll != null)
                {
                    RemoveLegacyMask(scroll.gameObject);
                    RectTransform srt = scroll.GetComponent<RectTransform>();
                    if (srt != null)
                    {
                        srt.anchorMin = Vector2.zero;
                        srt.anchorMax = Vector2.one;
                        srt.pivot = new Vector2(0.5f, 0.5f);
                        srt.offsetMin = new Vector2(12f, 12f);
                        srt.offsetMax = new Vector2(-12f, -56f);
                        srt.localScale = Vector3.one;
                    }
                    if (scroll.TryGetComponent(out Image sImg))
                    {
                        sImg.sprite = KaplaoUiSprites.Rect(0);
                        sImg.type = Image.Type.Sliced;
                        sImg.pixelsPerUnitMultiplier = 1f;
                        sImg.color = KaplaoUiTheme.TokenBgVoid;
                    }
                    KaplaoUiStyler.EnsureChildBorder(scroll, 0, 2, KaplaoUiTheme.TokenInkBorder);
                    Transform viewport = scroll.Find("Viewport");
                    if (viewport != null)
                    {
                        RemoveLegacyMask(viewport.gameObject);
                        EnsureRectMask2D(viewport.gameObject);
                        RectTransform vprt = viewport.GetComponent<RectTransform>();
                        if (vprt != null)
                        {
                            vprt.offsetMin = new Vector2(0f, 0f);
                            vprt.offsetMax = new Vector2(0f, 0f);
                        }
                        if (viewport.TryGetComponent(out Image vpImg))
                        {
                            vpImg.color = Color.clear;
                            vpImg.raycastTarget = false;
                        }
                        Transform content = viewport.Find("Content");
                        if (content != null && content.TryGetComponent(out VerticalLayoutGroup bVlg))
                        {
                            bVlg.spacing = 0f;
                            bVlg.padding = new RectOffset(0, 0, 0, 0);
                        }
                    }
                }

                AttachPanelAnimator(bannedPanel, PanelAnimStyle.PopScale);
            }

            Transform modPanel = canvas.transform.Find("ModeratorModerationPanel");
            if (modPanel != null)
            {
                KaplaoUiStyler.StylePanel(modPanel.gameObject, true, false);
                StyleButtonIfExists(modPanel, "AcceptButton", KaplaoButtonVariant.Success);
                StyleButtonIfExists(modPanel, "RejectButton", KaplaoButtonVariant.Secondary);
                StyleButtonIfExists(modPanel, "KickButton", KaplaoButtonVariant.Danger);
                StyleButtonIfExists(modPanel, "BanButton", KaplaoButtonVariant.Danger);
            }
        }

        static void PolishSampleSceneChat(Canvas canvas)
        {
            Transform chatRoot = canvas.transform.Find("ModeratedChatUiRoot");
            if (chatRoot != null)
            {
                RectTransform crt = chatRoot.GetComponent<RectTransform>();
                crt.anchorMin = Vector2.zero;
                crt.anchorMax = Vector2.zero;
                crt.pivot = Vector2.zero;
                crt.anchoredPosition = new Vector2(18f, 18f);
                crt.sizeDelta = new Vector2(420f, 300f);

                Transform chatScroll = chatRoot.Find("ChatPanel/ChatScroll");
                if (chatScroll != null)
                {
                    Transform viewport = chatScroll.Find("Viewport");
                    if (viewport != null)
                    {
                        RemoveLegacyMask(viewport.gameObject);
                        EnsureRectMask2D(viewport.gameObject);
                    }
                }
            }

            Transform devChat = canvas.transform.Find("DeveloperChatCanvas") ?? canvas.transform.Find("DeveloperChat");
            if (devChat != null)
            {
                Transform textArea = devChat.Find("ChatPanel/InputContainer/ChatInput/Text Area");
                if (textArea != null)
                    EnsureRectMask2D(textArea.gameObject);
            }
        }

        static void PolishSampleSceneCreateMode(Canvas canvas)
        {
            Transform createMode = canvas.transform.Find("CreateModeUI");
            if (createMode == null) return;

            string[] modeNames = { "UsualModeButton", "CreateModeButton", "CodeModeButton" };
            KaplaoButtonVariant[] modeVariants = { KaplaoButtonVariant.Secondary, KaplaoButtonVariant.Primary, KaplaoButtonVariant.Secondary };
            float[] modeX = { -200f, 0f, 200f };
            for (int i = 0; i < modeNames.Length; i++)
            {
                Transform modeT = createMode.Find(modeNames[i]);
                if (modeT == null) continue;
                RectTransform mrt = modeT.GetComponent<RectTransform>();
                if (mrt != null)
                {
                    mrt.anchorMin = new Vector2(0.5f, 1f);
                    mrt.anchorMax = new Vector2(0.5f, 1f);
                    mrt.pivot = new Vector2(0.5f, 0.5f);
                    mrt.anchoredPosition = new Vector2(modeX[i], -34f);
                    mrt.sizeDelta = new Vector2(150f, 50f);
                    mrt.localScale = Vector3.one;
                }
                StyleButtonIfExists(createMode, modeNames[i], modeVariants[i]);
                TextMeshProUGUI mTmp = modeT.GetComponentInChildren<TextMeshProUGUI>(true);
                if (mTmp != null)
                {
                    mTmp.fontSize = 16f;
                    mTmp.fontSizeMin = 13f;
                    mTmp.fontSizeMax = 16f;
                    mTmp.fontStyle = FontStyles.Bold;
                }
            }

            // Right-edge Create HUD stack (12px clean gaps below NetworkPingDisplay and HostSettingsUI)
            ConfigureRightHudButton(createMode, "CreateSettingsButton", -124f, 40f);
            ConfigureRightHudButton(canvas.transform, "ViewSoundsButton", -176f, 38f);
            ConfigureRightHudButton(canvas.transform, "ImportPngButton", -226f, 38f);
            ConfigureRightHudButton(canvas.transform, "ImportTextureButton", -276f, 38f);

            Transform toolbar = createMode.Find("SelectionToolbar");
            if (toolbar != null)
            {
                StyleButtonIfExists(toolbar, "DeleteButton", KaplaoButtonVariant.Danger);
                StyleButtonIfExists(toolbar, "DeselectButton", KaplaoButtonVariant.Secondary);
            }

            // SettingsPanel (Tile Settings)
            Transform settingsPanel = createMode.Find("SettingsPanel");
            if (settingsPanel != null)
            {
                RectTransform rt = settingsPanel.GetComponent<RectTransform>();
                rt.sizeDelta = new Vector2(440f, 480f);
                KaplaoUiStyler.StylePanel(settingsPanel.gameObject, true, false, forceReplaceSprite: true);
                StyleButtonIfExists(settingsPanel, "ApplyTransformButton", KaplaoButtonVariant.Success);
                StyleButtonIfExists(settingsPanel, "SettingsCloseButton", KaplaoButtonVariant.Secondary);
                AdjustToggleMargins(settingsPanel, 440f);
            }

            // CreateSettingsPanel
            Transform createSettings = createMode.Find("CreateSettingsPanel");
            if (createSettings != null)
            {
                RectTransform rt = createSettings.GetComponent<RectTransform>();
                rt.sizeDelta = new Vector2(380f, 620f);
                KaplaoUiStyler.StylePanel(createSettings.gameObject, true, false, forceReplaceSprite: true);
                StyleButtonIfExists(createSettings, "CreateSettingsSaveButton", KaplaoButtonVariant.Success);
                StyleButtonIfExists(createSettings, "CreateSettingsCloseButton", KaplaoButtonVariant.Secondary);
                AdjustToggleMargins(createSettings, 380f);
            }

            // Other dialogs
            string[] panels = new[]
            {
                "SetGroupPanel",
                "TileColorPanel",
                "ParticleEditorPanel",
                "KeyframeEditorPanel",
                "ExecutorEditorPanel"
            };

            for (int i = 0; i < panels.Length; i++)
            {
                Transform p = createMode.Find(panels[i]);
                if (p != null)
                    KaplaoUiStyler.StylePanel(p.gameObject, true, false, forceReplaceSprite: true);
            }

            Transform tileColorPanel = createMode.Find("TileColorPanel");
            if (tileColorPanel != null)
            {
                Slider[] colorSliders = tileColorPanel.GetComponentsInChildren<Slider>(true);
                for (int s = 0; s < colorSliders.Length; s++)
                    KaplaoUiStyler.StyleSlider(colorSliders[s]);
            }

            // Polish legacy import & picker panels
            PolishPickerAndImportPanels(canvas);
        }

        static void AdjustToggleMargins(Transform panel, float panelWidth = 380f)
        {
            if (panel == null) return;
            Toggle[] toggles = panel.GetComponentsInChildren<Toggle>(true);
            for (int i = 0; i < toggles.Length; i++)
            {
                RectTransform rt = toggles[i].GetComponent<RectTransform>();
                if (rt == null) continue;
                // If it's anchored top-left with fixed x near 160 or touches edges
                if (rt.anchorMin == new Vector2(0f, 1f) && rt.anchorMax == new Vector2(0f, 1f))
                {
                    rt.anchorMin = new Vector2(0.5f, 1f);
                    rt.anchorMax = new Vector2(0.5f, 1f);
                    rt.pivot = new Vector2(0.5f, 0.5f);
                    rt.anchoredPosition = new Vector2(0f, rt.anchoredPosition.y);
                    rt.sizeDelta = new Vector2(panelWidth - 48f, rt.sizeDelta.y > 0 ? rt.sizeDelta.y : 28f);
                }
            }
        }

        static void PolishPickerAndImportPanels(Canvas canvas)
        {
            if (canvas == null) return;

            // 1. SoundPickerPanel
            Transform soundPicker = canvas.transform.Find("SoundPickerPanel") ?? FindDeepChild(canvas.transform, "SoundPickerPanel");
            if (soundPicker != null)
            {
                KaplaoUiStyler.StylePanel(soundPicker.gameObject, true, false, forceReplaceSprite: true);
                Transform buttonsRow = soundPicker.Find("ButtonsRow") ?? FindDeepChild(soundPicker, "ButtonsRow");
                if (buttonsRow != null)
                {
                    UiButtonLeanScale ubls = buttonsRow.GetComponent<UiButtonLeanScale>();
                    if (ubls != null) UnityEngine.Object.DestroyImmediate(ubls);
                }
                StyleButtonIfExists(soundPicker, "BackButton", KaplaoButtonVariant.Secondary);
                StyleButtonIfExists(soundPicker, "CopyNameButton", KaplaoButtonVariant.Primary);
                StyleButtonIfExists(soundPicker, "CloseButton", KaplaoButtonVariant.Secondary);
                AttachPanelAnimator(soundPicker, PanelAnimStyle.PopScale);
            }

            // 2. TexturePickerPanel
            Transform texturePicker = canvas.transform.Find("TexturePickerPanel") ?? FindDeepChild(canvas.transform, "TexturePickerPanel");
            if (texturePicker != null)
            {
                KaplaoUiStyler.StylePanel(texturePicker.gameObject, true, false, forceReplaceSprite: true);
                StyleButtonIfExists(texturePicker, "CloseButton", KaplaoButtonVariant.Secondary);
                StyleButtonIfExists(texturePicker, "ChangeNameButton", KaplaoButtonVariant.Primary);
                AttachPanelAnimator(texturePicker, PanelAnimStyle.PopScale);
            }

            // 3. PngImportPanel, TextureImportPanel, SoundImportPanel
            string[] importPanels = new[] { "PngImportPanel", "TextureImportPanel", "SoundImportPanel" };
            foreach (var panelName in importPanels)
            {
                Transform p = canvas.transform.Find(panelName) ?? FindDeepChild(canvas.transform, panelName);
                if (p != null)
                {
                    KaplaoUiStyler.StylePanel(p.gameObject, true, false, forceReplaceSprite: true);
                    Button[] btns = p.GetComponentsInChildren<Button>(true);
                    foreach (var b in btns)
                    {
                        var roblox = b.GetComponent("RobloxStyleRect");
                        if (roblox != null) UnityEngine.Object.DestroyImmediate(roblox);
                        RectTransform brt = b.GetComponent<RectTransform>();
                        if (brt != null)
                        {
                            CenterPivotPreservingPosition(brt);
                        }
                        string bName = b.name.ToLowerInvariant();
                        if (bName.Contains("add"))
                            KaplaoUiStyler.StyleButton(b, KaplaoButtonVariant.Success);
                        else if (bName.Contains("select") || bName.Contains("import"))
                            KaplaoUiStyler.StyleButton(b, KaplaoButtonVariant.Primary);
                        else if (bName.Contains("close") || bName.Contains("cancel"))
                            KaplaoUiStyler.StyleButton(b, KaplaoButtonVariant.Secondary);
                    }
                    AttachPanelAnimator(p, PanelAnimStyle.PopScale);
                }
            }

            // 4. Canvas/DocPanel (and DocumentationPanel)
            Transform docPanel = canvas.transform.Find("DocPanel") ?? FindDeepChild(canvas.transform, "DocPanel") ??
                                 canvas.transform.Find("DocumentationPanel") ?? FindDeepChild(canvas.transform, "DocumentationPanel");
            if (docPanel != null)
            {
                StripRobloxStyleRectAndResetScale(docPanel);
                RectTransform docRt = docPanel.GetComponent<RectTransform>();
                if (docRt != null)
                {
                    docRt.anchorMin = new Vector2(0.5f, 0.5f);
                    docRt.anchorMax = new Vector2(0.5f, 0.5f);
                    docRt.pivot = new Vector2(0.5f, 0.5f);
                    docRt.anchoredPosition = Vector2.zero;
                    docRt.sizeDelta = new Vector2(760f, 540f);
                    docRt.localScale = Vector3.one;
                }
                KaplaoUiStyler.StylePanel(docPanel.gameObject, true, false, forceReplaceSprite: true);
                Transform okBtn = docPanel.Find("OKButton") ?? FindDeepChild(docPanel, "OKButton");
                if (okBtn != null)
                {
                    var roblox = okBtn.GetComponent("RobloxStyleRect");
                    if (roblox != null) UnityEngine.Object.DestroyImmediate(roblox);
                    RectTransform okRt = okBtn.GetComponent<RectTransform>();
                    if (okRt != null)
                    {
                        okRt.anchorMin = new Vector2(0.5f, 0f);
                        okRt.anchorMax = new Vector2(0.5f, 0f);
                        okRt.pivot = new Vector2(0.5f, 0f);
                        okRt.anchoredPosition = new Vector2(0f, 20f);
                        okRt.sizeDelta = new Vector2(130f, 38f);
                        okRt.localScale = Vector3.one;
                    }
                    Button b = okBtn.GetComponent<Button>();
                    if (b != null)
                        KaplaoUiStyler.StyleButton(b, KaplaoButtonVariant.Primary);
                }
                TextMeshProUGUI docText = docPanel.GetComponentInChildren<TextMeshProUGUI>(true);
                if (docText != null)
                {
                    docText.color = KaplaoUiTheme.TokenTextPrimary;
                }
                AttachPanelAnimator(docPanel, PanelAnimStyle.PopScale);
            }

            // 5. PromoteRunnerPanel, SelectionSettingsPanel, LevelSettingsPanel
            string[] extraPanels = new[] { "PromoteRunnerPanel", "SelectionSettingsPanel", "LevelSettingsPanel" };
            foreach (var extraName in extraPanels)
            {
                Transform ep = canvas.transform.Find(extraName) ?? FindDeepChild(canvas.transform, extraName);
                if (ep != null)
                {
                    KaplaoUiStyler.StylePanel(ep.gameObject, true, false, forceReplaceSprite: true);
                    AttachPanelAnimator(ep, PanelAnimStyle.PopScale);
                }
            }
        }

        public static void CenterPivotPreservingPosition(RectTransform rt)
        {
            if (rt == null) return;
            Vector2 newPivot = new Vector2(0.5f, 0.5f);
            if ((rt.pivot - newPivot).sqrMagnitude < 0.0001f) return;
            // Skip elements driven by RobloxStyleRect (RobloxStyleRect overwrites pivot in Update)
            if (rt.GetComponent("RobloxStyleRect") != null) return;

            Vector2 size = rt.rect.size;
            if (size.sqrMagnitude < 0.01f) size = rt.sizeDelta;
            Vector2 deltaPivot = newPivot - rt.pivot;
            Vector3 deltaPos = new Vector3(deltaPivot.x * size.x * rt.localScale.x, deltaPivot.y * size.y * rt.localScale.y, 0f);
            rt.pivot = newPivot;
            rt.anchoredPosition += (Vector2)deltaPos;
        }

        static void CenterAllButtonPivots(Transform root)
        {
            if (root == null) return;
            Button[] buttons = root.GetComponentsInChildren<Button>(true);
            for (int i = 0; i < buttons.Length; i++)
            {
                Button b = buttons[i];
                if (b == null) continue;
                RectTransform rt = b.GetComponent<RectTransform>();
                if (rt == null) continue;
                if (rt.anchorMin != rt.anchorMax) continue; // Skip stretch full-size buttons
                CenterPivotPreservingPosition(rt);
            }
        }

        static void FixNestedButtonsAndScales(Transform root)
        {
            if (root == null) return;

            // Remove UiButtonLeanScale from containers like 'Buttons' and 'ButtonsRow' that have no Selectable
            UiButtonLeanScale[] allScales = root.GetComponentsInChildren<UiButtonLeanScale>(true);
            for (int i = 0; i < allScales.Length; i++)
            {
                if (allScales[i] == null) continue;
                if (allScales[i].GetComponent<Selectable>() == null)
                {
                    UnityEngine.Object.DestroyImmediate(allScales[i]);
                }
            }

            // Ensure every button targets strictly its own RectTransform
            Button[] allButtons = root.GetComponentsInChildren<Button>(true);
            for (int i = 0; i < allButtons.Length; i++)
            {
                Button btn = allButtons[i];
                if (btn == null) continue;
                RectTransform brt = btn.GetComponent<RectTransform>();
                if (brt != null && brt.anchorMin == brt.anchorMax)
                {
                    CenterPivotPreservingPosition(brt);
                }
                UiButtonLeanScale scale = btn.GetComponent<UiButtonLeanScale>();
                if (scale != null)
                {
                    scale.Initialize();
                }
            }
        }

        static void PolishSampleSceneCodeMode(Canvas canvas)
        {
            Transform codeMode = canvas.transform.Find("CodeModeOverlay") ?? canvas.transform.Find("CodeModeIde");
            if (codeMode != null)
            {
                KaplaoUiStyler.StylePanel(codeMode.gameObject, true, false);

                Transform fileTreePanel = codeMode.Find("FileTreePanel");
                if (fileTreePanel != null)
                {
                    if (fileTreePanel.TryGetComponent(out Image ftpImg))
                    {
                        ftpImg.sprite = KaplaoUiSprites.Rect(0);
                        ftpImg.color = KaplaoUiTheme.TokenBgVoid;
                    }

                    Transform fileTreeScroll = fileTreePanel.Find("FileTreeScroll");
                    if (fileTreeScroll != null)
                    {
                        if (fileTreeScroll.TryGetComponent(out Image ftsImg))
                        {
                            ftsImg.color = Color.clear;
                            ftsImg.raycastTarget = true;
                        }

                        Transform viewport = fileTreeScroll.Find("Viewport");
                        if (viewport != null)
                        {
                            EnsureRectMask2D(viewport.gameObject);
                            if (viewport.TryGetComponent(out Image vpImg))
                            {
                                vpImg.color = Color.clear;
                                vpImg.raycastTarget = false;
                            }
                        }
                    }
                }

                Transform outputPanel = codeMode.Find("CodeOutputPanel");
                if (outputPanel != null)
                {
                    RectTransform outRect = outputPanel.GetComponent<RectTransform>();
                    if (outRect != null)
                    {
                        outRect.offsetMin = new Vector2(KaplaoCodeModeUi.FileTreeWidth + 8f, 56f);
                        outRect.offsetMax = new Vector2(-8f, 56f + 150f);
                    }
                }

                Transform docBtn = codeMode.Find("DocumentationButton") ?? codeMode.Find("DocsButton");
                Transform statusLbl = codeMode.Find("CodeStatusLabel") ?? codeMode.Find("StatusLabel");
                Transform runBtn = codeMode.Find("RunScriptButton") ?? codeMode.Find("RunButton");

                if (docBtn != null)
                {
                    docBtn.SetAsLastSibling();
                    RectTransform drt = docBtn.GetComponent<RectTransform>();
                    if (drt != null)
                    {
                        drt.anchorMin = new Vector2(0f, 0f);
                        drt.anchorMax = new Vector2(0f, 0f);
                        drt.pivot = new Vector2(0.5f, 0.5f);
                        drt.sizeDelta = new Vector2(150f, 34f);
                        drt.anchoredPosition = new Vector2(KaplaoCodeModeUi.FileTreeWidth + 92f, 28f);
                    }
                }
                if (statusLbl != null)
                {
                    statusLbl.SetAsLastSibling();
                    RectTransform srt = statusLbl.GetComponent<RectTransform>();
                    if (srt != null)
                    {
                        srt.anchorMin = new Vector2(0.5f, 0f);
                        srt.anchorMax = new Vector2(0.5f, 0f);
                        srt.pivot = new Vector2(0.5f, 0.5f);
                        srt.sizeDelta = new Vector2(500f, 30f);
                        srt.anchoredPosition = new Vector2(KaplaoCodeModeUi.FileTreeWidth * 0.5f, 28f);
                    }
                    if (statusLbl.TryGetComponent(out TextMeshProUGUI statusTmp))
                        statusTmp.raycastTarget = false;
                }
                if (runBtn != null)
                {
                    runBtn.SetAsLastSibling();
                    RectTransform rrt = runBtn.GetComponent<RectTransform>();
                    if (rrt != null)
                    {
                        rrt.anchorMin = new Vector2(1f, 0f);
                        rrt.anchorMax = new Vector2(1f, 0f);
                        rrt.pivot = new Vector2(0.5f, 0.5f);
                        rrt.sizeDelta = new Vector2(120f, 34f);
                        rrt.anchoredPosition = new Vector2(-80f, 28f);
                    }
                }

                Transform ctx = codeMode.Find("CodeContextMenu");
                if (ctx != null) ctx.SetAsLastSibling();
                Transform namePrompt = codeMode.Find("NamePrompt");
                if (namePrompt != null) namePrompt.SetAsLastSibling();
                Transform delConfirm = codeMode.Find("DeleteConfirm");
                if (delConfirm != null) delConfirm.SetAsLastSibling();
            }
        }

        static void PolishSampleSceneHud(Canvas canvas)
        {
            NetworkPingDisplay ping = canvas.GetComponentInChildren<NetworkPingDisplay>(true);
            if (ping != null)
            {
                ping.RebuildPill();
            }

            Transform hostSettings = canvas.transform.Find("HostSettingsUI");
            if (hostSettings != null)
            {
                RectTransform hsRt = hostSettings.GetComponent<RectTransform>();
                hsRt.anchorMin = new Vector2(1f, 1f);
                hsRt.anchorMax = new Vector2(1f, 1f);
                hsRt.pivot = new Vector2(1f, 1f);
                hsRt.anchoredPosition = new Vector2(-16f, -62f);
                hsRt.sizeDelta = new Vector2(290f, 50f);
                KaplaoUiStyler.StylePanel(hostSettings.gameObject, true, false);

                Toggle runnerToggle = hostSettings.GetComponentInChildren<Toggle>(true);
                if (runnerToggle != null)
                {
                    KaplaoUiStyler.StyleToggleAsSwitch(runnerToggle);

                    RectTransform rtToggle = runnerToggle.GetComponent<RectTransform>();
                    if (rtToggle != null)
                    {
                        rtToggle.anchorMin = Vector2.zero;
                        rtToggle.anchorMax = Vector2.one;
                        rtToggle.offsetMin = new Vector2(14f, 6f);
                        rtToggle.offsetMax = new Vector2(-14f, -6f);
                    }

                    Transform bgTrans = runnerToggle.transform.Find("Background");
                    if (bgTrans != null && bgTrans.TryGetComponent(out RectTransform bgRt))
                    {
                        bgRt.anchorMin = new Vector2(0f, 0.5f);
                        bgRt.anchorMax = new Vector2(0f, 0.5f);
                        bgRt.pivot = new Vector2(0f, 0.5f);
                        bgRt.anchoredPosition = Vector2.zero;
                    }

                    Transform labelTrans = runnerToggle.transform.Find("Label");
                    if (labelTrans != null && labelTrans.TryGetComponent(out RectTransform lblRt))
                    {
                        lblRt.anchorMin = Vector2.zero;
                        lblRt.anchorMax = Vector2.one;
                        lblRt.offsetMin = new Vector2(56f, 0f);
                        lblRt.offsetMax = Vector2.zero;
                        if (labelTrans.TryGetComponent(out TextMeshProUGUI tmp))
                        {
                            tmp.alignment = TextAlignmentOptions.MidlineLeft;
                            tmp.fontSize = 14f;
                            tmp.fontSizeMin = 12f;
                            tmp.fontSizeMax = 15f;
                            tmp.fontStyle = FontStyles.Bold;
                            tmp.color = KaplaoUiTheme.TokenTextPrimary;
                        }
                    }
                }
            }

            Transform coords = FindDeepChild(canvas.transform, "CursorCoordinatesLabel");
            if (coords != null)
            {
                KaplaoUiStyler.DestroyChildIfExists(coords, "CoordsPillBg");

                RectTransform crt = coords.GetComponent<RectTransform>();
                if (crt != null)
                {
                    crt.anchorMin = new Vector2(1f, 0f);
                    crt.anchorMax = new Vector2(1f, 0f);
                    crt.pivot = new Vector2(1f, 0f);
                    crt.anchoredPosition = new Vector2(-24f, 20f);
                    crt.sizeDelta = new Vector2(190f, 30f);
                }
                if (coords.TryGetComponent(out TextMeshProUGUI tmp))
                {
                    tmp.alignment = TextAlignmentOptions.Center;
                    tmp.fontSize = 14f;
                    tmp.fontStyle = FontStyles.Bold;
                    tmp.color = KaplaoUiTheme.TokenTextPrimary;
                    tmp.raycastTarget = false;
                }

                Transform parent = coords.parent;
                if (parent != null)
                {
                    Transform existingBg = parent.Find("CursorCoordinatesBg");
                    GameObject bgGo = existingBg != null
                        ? existingBg.gameObject
                        : new GameObject("CursorCoordinatesBg", typeof(RectTransform), typeof(CanvasRenderer), typeof(Image));
                    if (existingBg == null)
                        bgGo.transform.SetParent(parent, false);
                    int idx = coords.GetSiblingIndex();
                    if (bgGo.transform.GetSiblingIndex() > idx)
                        bgGo.transform.SetSiblingIndex(idx);

                    RectTransform bgRt = bgGo.GetComponent<RectTransform>();
                    bgRt.anchorMin = new Vector2(1f, 0f);
                    bgRt.anchorMax = new Vector2(1f, 0f);
                    bgRt.pivot = new Vector2(1f, 0f);
                    bgRt.anchoredPosition = new Vector2(-16f, 16f);
                    bgRt.sizeDelta = new Vector2(206f, 38f);

                    Image bgImg = bgGo.GetComponent<Image>();
                    bgImg.sprite = KaplaoUiSprites.Rect(2);
                    bgImg.type = Image.Type.Sliced;
                    bgImg.color = KaplaoUiTheme.TokenSurfacePanel;
                    bgImg.raycastTarget = false;
                    KaplaoUiStyler.EnsureChildBorder(bgGo.transform, 2, 2, KaplaoUiTheme.TokenInkBorder);
                }
            }
        }

        #endregion

        #region Helpers

        static TMP_FontAsset ResolveUnifiedMenuFont(Canvas canvas)
        {
            TMP_FontAsset font = AssetDatabase.LoadAssetAtPath<TMP_FontAsset>("Assets/Fonts/Belepotan.asset");
            if (font != null)
                return font;

            if (canvas != null)
            {
                Transform sp = canvas.transform.Find("MainPanel/MainMenuButtonsGroup/SinglePlayerButton")
                    ?? canvas.transform.Find("MainPanel/SinglePlayerButton");
                if (sp != null)
                {
                    TextMeshProUGUI tmp = sp.GetComponentInChildren<TextMeshProUGUI>(true);
                    if (tmp != null && tmp.font != null)
                        return tmp.font;
                }
            }

            return null;
        }

        static void ApplyFontRecursive(Transform root, TMP_FontAsset font)
        {
            if (root == null || font == null) return;
            TextMeshProUGUI[] tmps = root.GetComponentsInChildren<TextMeshProUGUI>(true);
            for (int i = 0; i < tmps.Length; i++)
            {
                if (tmps[i] != null)
                    tmps[i].font = font;
            }
        }

        static void ConfigureRightHudButton(Transform searchRoot, string buttonName, float anchoredY, float height)
        {
            if (searchRoot == null) return;
            Transform btnT = searchRoot.Find(buttonName) ?? FindDeepChild(searchRoot, buttonName);
            if (btnT == null) return;

            var roblox = btnT.GetComponent("RobloxStyleRect");
            if (roblox != null)
                UnityEngine.Object.DestroyImmediate(roblox);

            RectTransform rt = btnT.GetComponent<RectTransform>();
            if (rt != null)
            {
                rt.anchorMin = new Vector2(1f, 1f);
                rt.anchorMax = new Vector2(1f, 1f);
                rt.pivot = new Vector2(1f, 1f);
                rt.anchoredPosition = new Vector2(-16f, anchoredY);
                rt.sizeDelta = new Vector2(168f, height);
                rt.localScale = Vector3.one;
            }

            if (btnT.TryGetComponent(out Button btn))
                KaplaoUiStyler.StyleButton(btn, KaplaoButtonVariant.Secondary, forceReplaceSprite: true);

            TextMeshProUGUI tmp = btnT.GetComponentInChildren<TextMeshProUGUI>(true);
            if (tmp != null)
            {
                tmp.fontSize = 15f;
                tmp.fontSizeMin = 12f;
                tmp.fontSizeMax = 15f;
                tmp.fontStyle = FontStyles.Bold;
                tmp.raycastTarget = false;
            }
        }

        static void StyleButtonIfExists(Transform parent, string relativePath, KaplaoButtonVariant variant)
        {
            if (parent == null) return;
            Transform t = parent.Find(relativePath);
            if (t != null && t.TryGetComponent(out Button btn))
                KaplaoUiStyler.StyleButton(btn, variant);
        }

        static void StyleMenuButtonWithLayout(Transform parent, string name, KaplaoButtonVariant variant, float width = 280f, float height = 44f)
        {
            Transform t = parent.Find(name);
            if (t == null) return;

            if (t.TryGetComponent(out Button btn))
                KaplaoUiStyler.StyleButton(btn, variant);

            RectTransform rt = t.GetComponent<RectTransform>();
            if (rt != null)
            {
                rt.sizeDelta = new Vector2(width, height);
                rt.localScale = Vector3.one;
            }

            LayoutElement le = t.GetComponent<LayoutElement>() ?? t.gameObject.AddComponent<LayoutElement>();
            le.preferredWidth = width;
            le.preferredHeight = height;
            le.minWidth = width;
            le.minHeight = height;

            TextMeshProUGUI label = t.GetComponentInChildren<TextMeshProUGUI>(true);
            if (label != null)
            {
                RectTransform labelRt = label.rectTransform;
                labelRt.anchorMin = Vector2.zero;
                labelRt.anchorMax = Vector2.one;
                labelRt.offsetMin = new Vector2(12f, 2f);
                labelRt.offsetMax = new Vector2(-12f, -2f);
                label.raycastTarget = false;
            }
        }

        static void SetAnchored(Transform t, Vector2 pos, Vector2? size = null)
        {
            if (t == null) return;
            if (t is RectTransform rt)
            {
                rt.anchorMin = new Vector2(0.5f, 0.5f);
                rt.anchorMax = new Vector2(0.5f, 0.5f);
                rt.pivot = new Vector2(0.5f, 0.5f);
                rt.anchoredPosition = pos;
                if (size.HasValue)
                    rt.sizeDelta = size.Value;
            }
        }

        static void SetPanelActive(Transform t, bool active)
        {
            if (t != null)
                t.gameObject.SetActive(active);
        }

        static void StripRobloxStyleRect(Transform root)
        {
            StripRobloxStyleRectAndResetScale(root);
        }

        static void StripRobloxStyleRectAndResetScale(Transform root)
        {
            if (root == null) return;
            var scripts = root.GetComponentsInChildren<MonoBehaviour>(true);
            for (int i = 0; i < scripts.Length; i++)
            {
                var s = scripts[i];
                if (s != null && s.GetType().Name == "RobloxStyleRect")
                {
                    UnityEngine.Object.DestroyImmediate(s);
                }
            }

            var transforms = root.GetComponentsInChildren<Transform>(true);
            for (int i = 0; i < transforms.Length; i++)
            {
                Transform t = transforms[i];
                if (t == null) continue;
                if (t.name == "LayerPrevButton")
                    t.localScale = new Vector3(-0.8f, 0.8f, 1f);
                else if (t.name == "LayerNextButton")
                    t.localScale = new Vector3(0.8f, 0.8f, 1f);
                else
                    t.localScale = Vector3.one;
            }
        }

        static void RemoveAllButtonGlows(Transform root)
        {
            if (root == null) return;
            var all = root.GetComponentsInChildren<Transform>(true);
            for (int i = 0; i < all.Length; i++)
            {
                Transform t = all[i];
                if (t != null && (t.name == "UI_BtnGlow" || t.name == "UI_TopGlow" || t.name == "UI_Shadow"))
                {
                    UnityEngine.Object.DestroyImmediate(t.gameObject);
                }
            }
        }

        static void RefreshAllShadows(Transform root)
        {
            if (root == null) return;
            var all = root.GetComponentsInChildren<Transform>(true);
            for (int i = 0; i < all.Length; i++)
            {
                Transform t = all[i];
                if (t != null && (t.name == "UI_Shadow" || t.name == "UI_TopGlow"))
                {
                    UnityEngine.Object.DestroyImmediate(t.gameObject);
                }
            }
        }

        static void CleanAllScrollViewports(Transform root)
        {
            if (root == null) return;
            ScrollRect[] srs = root.GetComponentsInChildren<ScrollRect>(true);
            for (int i = 0; i < srs.Length; i++)
            {
                ScrollRect sr = srs[i];
                if (sr == null) continue;
                KaplaoUiStyler.StyleScrollView(sr);
                if (sr.viewport != null && sr.viewport.transform != sr.transform)
                {
                    EnsureRectMask2D(sr.viewport.gameObject);
                    if (sr.viewport.TryGetComponent(out Image vpImg))
                    {
                        vpImg.color = Color.clear;
                        vpImg.raycastTarget = false;
                    }
                }
            }

            Mask[] masks = root.GetComponentsInChildren<Mask>(true);
            for (int i = 0; i < masks.Length; i++)
            {
                Mask m = masks[i];
                if (m == null) continue;
                if (m.GetComponent<ScrollRect>() != null || m.GetComponentInParent<ScrollRect>(true) != null || m.name == "Viewport")
                {
                    GameObject go = m.gameObject;
                    if (go.GetComponent<RectMask2D>() == null)
                        go.AddComponent<RectMask2D>();
                    UnityEngine.Object.DestroyImmediate(m);
                }
            }

            TMP_Dropdown[] dropdowns = root.GetComponentsInChildren<TMP_Dropdown>(true);
            for (int i = 0; i < dropdowns.Length; i++)
            {
                TMP_Dropdown dd = dropdowns[i];
                if (dd == null) continue;
                KaplaoUiStyler.StyleDropdown(dd);
                if (dd.template != null)
                {
                    Transform vp = dd.template.Find("Viewport");
                    if (vp != null)
                    {
                        EnsureRectMask2D(vp.gameObject);
                        if (vp.TryGetComponent(out Image vpImg))
                        {
                            vpImg.color = Color.clear;
                            vpImg.raycastTarget = false;
                        }
                    }
                }
            }
        }

        static void EnsureNonInteractiveRaycastsDisabled(Transform root)
        {
            if (root == null) return;
            var images = root.GetComponentsInChildren<Image>(true);
            for (int i = 0; i < images.Length; i++)
            {
                string n = images[i].gameObject.name;
                if (n == "UI_Shadow" || n == "UI_Border" || n == "UI_TopGlow" || n == "UI_Ripple")
                {
                    images[i].raycastTarget = false;
                }
            }
            var texts = root.GetComponentsInChildren<TextMeshProUGUI>(true);
            for (int i = 0; i < texts.Length; i++)
            {
                string n = texts[i].gameObject.name;
                if (n == "Title" || n == "Title2" || n == "StatusText" || n == "NetworkStatusText" ||
                    n == "EmptyStateLabel" || n == "Subtitle" || n == "SkinLabel" || n == "AccountEmailLabel" ||
                    n == "Warning" || n == "ValueBadge")
                {
                    texts[i].raycastTarget = false;
                }
            }
        }

        static void SetLabelAndControl(Transform parent, string labelName, string controlName, float y, float controlHeight)
        {
            if (parent == null) return;
            Transform lbl = parent.Find(labelName);
            if (lbl != null)
            {
                StripRobloxStyleRectAndResetScale(lbl);
                RectTransform lrt = lbl.GetComponent<RectTransform>();
                if (lrt != null)
                {
                    lrt.anchorMin = new Vector2(0.5f, 0.5f);
                    lrt.anchorMax = new Vector2(0.5f, 0.5f);
                    lrt.pivot = new Vector2(1f, 0.5f);
                    lrt.anchoredPosition = new Vector2(-115f, y);
                    lrt.sizeDelta = new Vector2(200f, 32f);
                    lrt.localScale = Vector3.one;
                }
                if (lbl.TryGetComponent(out TextMeshProUGUI tmp))
                {
                    tmp.alignment = TextAlignmentOptions.MidlineRight;
                    tmp.fontSize = 14f;
                    tmp.color = KaplaoUiTheme.TokenTextMuted;
                    tmp.raycastTarget = false;
                }
            }

            Transform ctrl = parent.Find(controlName);
            if (ctrl != null)
            {
                StripRobloxStyleRectAndResetScale(ctrl);
                RectTransform crt = ctrl.GetComponent<RectTransform>();
                if (crt != null)
                {
                    crt.anchorMin = new Vector2(0.5f, 0.5f);
                    crt.anchorMax = new Vector2(0.5f, 0.5f);
                    crt.pivot = new Vector2(0f, 0.5f);
                    crt.anchoredPosition = new Vector2(-95f, y);
                    crt.sizeDelta = new Vector2(340f, controlHeight);
                    crt.localScale = Vector3.one;
                }
            }
        }

        static Sprite LoadSpriteOrSubSprite(string path)
        {
            Sprite s = AssetDatabase.LoadAssetAtPath<Sprite>(path);
            if (s != null) return s;
            UnityEngine.Object[] assets = AssetDatabase.LoadAllAssetsAtPath(path);
            if (assets != null)
            {
                for (int i = 0; i < assets.Length; i++)
                {
                    if (assets[i] is Sprite sub && !string.IsNullOrEmpty(sub.name))
                        return sub;
                }
            }
            return null;
        }

        static void SetProtectedSlotIcon(Transform t, Sprite sprite)
        {
            if (t == null) return;
            Transform glow = t.Find("UI_BtnGlow");
            if (glow != null) UnityEngine.Object.DestroyImmediate(glow.gameObject);
            Transform border = t.Find("UI_Border");
            if (border != null) UnityEngine.Object.DestroyImmediate(border.gameObject);

            if (t.TryGetComponent(out Image img))
            {
                if (sprite != null)
                    img.sprite = sprite;
                img.color = Color.white;
                img.preserveAspect = true;
                img.type = Image.Type.Simple;
            }

            if (t.TryGetComponent(out UiButtonLeanScale scale))
            {
                scale.SetBaseColors(Color.white, Color.clear);
            }

            Transform info = t.Find("InfoButton");
            if (info != null)
            {
                Transform infoGlow = info.Find("UI_BtnGlow");
                if (infoGlow != null) UnityEngine.Object.DestroyImmediate(infoGlow.gameObject);
                Transform infoBorder = info.Find("UI_Border");
                if (infoBorder != null) UnityEngine.Object.DestroyImmediate(infoBorder.gameObject);

                if (info.TryGetComponent(out Image infoImg))
                {
                    infoImg.color = Color.white;
                    infoImg.preserveAspect = true;
                }
                if (info.TryGetComponent(out UiButtonLeanScale infoScale))
                {
                    infoScale.SetBaseColors(Color.white, Color.clear);
                }
            }
        }

        static Transform FindDeepChild(Transform parent, string name)
        {
            if (parent == null) return null;
            if (parent.name == name) return parent;
            for (int i = 0; i < parent.childCount; i++)
            {
                Transform found = FindDeepChild(parent.GetChild(i), name);
                if (found != null) return found;
            }
            return null;
        }

        static void RestoreSampleSceneIcons(Canvas canvas, Scene scene)
        {
            if (canvas == null) return;

            Sprite cursorSprite = LoadSpriteOrSubSprite("Assets/Sprites/Cursor/cursor_released.png");
            Sprite palmSprite = LoadSpriteOrSubSprite("Assets/Sprites/Cursor/101-palm-hands-png-hand-image--Photoroom.png");
            Sprite crosshairSprite = LoadSpriteOrSubSprite("Assets/Sprites/Cursor/a-red-line-art-icon-of-a-crosshair-with-a-central-dot-representing-a-tactical-dot-sight-or-red-dot-sight-free-vector-Photoroom.png");
            Sprite triangleSprite = LoadSpriteOrSubSprite("Assets/Sprites/Triangle.png");
            Sprite trashSprite = LoadSpriteOrSubSprite("Assets/Sprites/Cursor/4436879.png");
            Sprite particleSprite = LoadSpriteOrSubSprite("Assets/Sprites/favpng_9f26e9efcc5b7879fe9eeffe100f49c3.png");
            Sprite keyframeSprite = LoadSpriteOrSubSprite("Assets/Sprites/favpng_6374a0db9667374a82a20da688e86eb9.png");
            Sprite executorSprite = LoadSpriteOrSubSprite("Assets/Sprites/laptop-pixel-art-cartoon-illustration-free-png.png");
            Sprite arrowSprite = LoadSpriteOrSubSprite("Assets/Sprites/arrow.png");
            Sprite rightArrowSprite = LoadSpriteOrSubSprite("Assets/Sprites/right-arrow-button.png");
            Sprite sendSprite = LoadSpriteOrSubSprite("Assets/Sprites/send.png");
            Sprite infoSprite = LoadSpriteOrSubSprite("Assets/Sprites/UI/info.png");

            GameObject triggerPrefab = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Prefabs/TriggerTile.prefab");
            Sprite triggerSprite = triggerPrefab != null && triggerPrefab.TryGetComponent(out SpriteRenderer trSr) ? trSr.sprite : LoadSpriteOrSubSprite("Assets/Sprites/Cursor/224679.png");

            GameObject blockPrefab = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Prefabs/BlockTile.prefab");
            Sprite blockSprite = blockPrefab != null && blockPrefab.TryGetComponent(out SpriteRenderer blkSr) ? blkSr.sprite : null;

            Transform usualSlots = FindDeepChild(canvas.transform, "UsualToolSlots");
            if (usualSlots != null)
            {
                SetProtectedSlotIcon(usualSlots.Find("Slot1Button"), cursorSprite);
                SetProtectedSlotIcon(usualSlots.Find("Slot2Button"), palmSprite);
                SetProtectedSlotIcon(usualSlots.Find("Slot3Button"), crosshairSprite);
            }

            Transform createSlots = FindDeepChild(canvas.transform, "CreateToolSlots");
            if (createSlots != null)
            {
                SetProtectedSlotIcon(createSlots.Find("Slot1Button"), cursorSprite);
                if (blockSprite != null)
                    SetProtectedSlotIcon(createSlots.Find("Slot2Button"), blockSprite);
                SetProtectedSlotIcon(createSlots.Find("Slot3Button"), triangleSprite);
                if (triggerSprite != null)
                    SetProtectedSlotIcon(createSlots.Find("Slot4Button"), triggerSprite);
                SetProtectedSlotIcon(createSlots.Find("Slot5Button"), trashSprite);
                SetProtectedSlotIcon(createSlots.Find("Slot6Button"), particleSprite);
                SetProtectedSlotIcon(createSlots.Find("Slot7Button"), keyframeSprite);
                SetProtectedSlotIcon(createSlots.Find("Slot8Button"), executorSprite);

                for (int i = 1; i <= 8; i++)
                {
                    Transform slot = createSlots.Find($"Slot{i}Button");
                    if (slot != null)
                    {
                        Transform info = slot.Find("InfoButton");
                        if (info != null && infoSprite != null)
                        {
                            SetProtectedSlotIcon(info, infoSprite);
                        }
                    }
                }
            }

            Transform prev = FindDeepChild(canvas.transform, "LayerPrevButton");
            if (prev != null)
            {
                SetProtectedSlotIcon(prev, arrowSprite);
                RectTransform prt = prev.GetComponent<RectTransform>();
                if (prt != null) prt.localScale = new Vector3(-0.8f, 0.8f, 1f);
            }

            Transform next = FindDeepChild(canvas.transform, "LayerNextButton");
            if (next != null)
            {
                SetProtectedSlotIcon(next, arrowSprite);
                RectTransform nrt = next.GetComponent<RectTransform>();
                if (nrt != null) nrt.localScale = new Vector3(0.8f, 0.8f, 1f);
            }

            Transform movePad = FindDeepChild(canvas.transform, "SelectionMovePad");
            if (movePad != null)
            {
                SetProtectedSlotIcon(movePad.Find("MoveRightButton"), rightArrowSprite);
                Transform moveLeft = movePad.Find("MoveLeftButton");
                if (moveLeft != null)
                {
                    SetProtectedSlotIcon(moveLeft, rightArrowSprite);
                    RectTransform mlrt = moveLeft.GetComponent<RectTransform>();
                    if (mlrt != null) mlrt.localScale = new Vector3(-1f, 1f, 1f);
                }
            }

            GameObject[] roots = scene.GetRootGameObjects();
            for (int r = 0; r < roots.Length; r++)
            {
                Button[] allButtons = roots[r].GetComponentsInChildren<Button>(true);
                for (int i = 0; i < allButtons.Length; i++)
                {
                    Button b = allButtons[i];
                    if (b.name == "SendButton")
                        SetProtectedSlotIcon(b.transform, sendSprite);
                    else if (b.name == "InfoButton")
                        SetProtectedSlotIcon(b.transform, infoSprite);
                }
            }
        }

        static void EnsureRectMask2D(GameObject target)
        {
            if (target == null) return;
            RemoveLegacyMask(target);
            if (target.GetComponent<RectMask2D>() == null)
                target.AddComponent<RectMask2D>();
            if (target.TryGetComponent(out Image img))
            {
                img.color = Color.clear;
                img.raycastTarget = false;
            }
        }

        static void RemoveLegacyMask(GameObject target)
        {
            if (target == null) return;
            Mask mask = target.GetComponent<Mask>();
            if (mask != null)
                UnityEngine.Object.DestroyImmediate(mask);
        }

        #endregion
    }
}
#endif
