using System;
using System.Collections.Generic;
using KaplaoGames.Client;
using KaplaoGames.Shared;
using KaplaoGames.UI.Animation;
using KaplaoGames.UI.Theme;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace KaplaoGames.UI
{
    /// <summary>
    /// Arcade Neo-Brutalist KapCoins Shop, Inventory, Rewards & Marketplace modal panel (DESIGN.md).
    /// </summary>
    [DisallowMultipleComponent]
    [AddComponentMenu("Kaplao/UI/KapCoins Shop UI")]
    public class KaplaoShopUi : MonoBehaviour
    {
        public enum ShopTab
        {
            Shop = 0,
            Inventory = 1,
            Rewards = 2,
            Market = 3
        }

        [SerializeField] Button shopButton;
        [SerializeField] GameObject panelRoot;
        [SerializeField] TextMeshProUGUI balanceLabel;
        [SerializeField] Button refreshButton;
        [SerializeField] Button closeButton;
        [SerializeField] Button tabShopButton;
        [SerializeField] Button tabInventoryButton;
        [SerializeField] Button tabRewardsButton;
        [SerializeField] Button tabMarketButton;
        [SerializeField] GameObject tabsRow;
        [SerializeField] ScrollRect scrollRect;
        [SerializeField] Transform listContent;
        [SerializeField] GameObject guestNoticeRoot;
        [SerializeField] Button guestSignInButton;
        [SerializeField] TextMeshProUGUI statusLabel;

        readonly List<GameObject> spawnedCards = new List<GameObject>();
        readonly Dictionary<string, float> socialCheckReadyAt = new Dictionary<string, float>(StringComparer.OrdinalIgnoreCase);

        ShopTab activeTab = ShopTab.Shop;
        bool isLoading;
        bool isBusyAction;
        int requestEpoch;
        MainMenuUI mainMenu;
        string activeStatusKey;
        object[] activeStatusArgs;

        // Marketplace state
        KaplaoMarketListingsResponse cachedMarketResponse;
        bool isMarketLoading;
        string marketTypeFilter = "all"; // "all" | "skin" | "nickname_preset"
        string marketSort = "price_asc"; // "price_asc" | "newest"
        string pendingBuyListingId;
        float pendingBuyExpireAt;
        Button pendingBuyButton;
        TextMeshProUGUI pendingBuyButtonText;

        // Inline Sell Overlay inside ShopPanel
        GameObject sellOverlayRoot;
        TextMeshProUGUI sellOverlayTitleLabel;
        TextMeshProUGUI sellOverlayItemLabel;
        TextMeshProUGUI sellOverlayStatsLabel;
        TMP_InputField sellOverlayPriceInput;
        TextMeshProUGUI sellOverlayPlaceholderLabel;
        TextMeshProUGUI sellOverlayFeeLabel;
        TextMeshProUGUI sellOverlayCancelLabel;
        Button sellOverlayConfirmButton;
        TextMeshProUGUI sellOverlayConfirmLabel;
        KaplaoInventoryItem sellOverlayTargetItem;

        // Live-updated UI references for timers on the Rewards tab
        TextMeshProUGUI dailyCountdownSubtitle;
        Button dailyClaimButton;
        TextMeshProUGUI dailyClaimButtonText;
        DateTime? dailyNextClaimUtc;
        bool dailyCanClaim;
        long dailyNextRewardAmount;
        int dailyStreak;
        readonly Dictionary<string, (Button btn, TextMeshProUGUI label, KaplaoSocialQuest quest)> socialButtons
            = new Dictionary<string, (Button, TextMeshProUGUI, KaplaoSocialQuest)>(StringComparer.OrdinalIgnoreCase);

        void Awake()
        {
            TryAutoWireMissingRefs();
            if (panelRoot != null)
                panelRoot.SetActive(false);
            if (shopButton != null)
                shopButton.gameObject.SetActive(true);
        }

        void OnEnable()
        {
            TryAutoWireMissingRefs();
            mainMenu = GetComponent<MainMenuUI>() ?? FindFirstObjectByType<MainMenuUI>();

            if (shopButton != null)
            {
                shopButton.onClick.RemoveListener(OpenPanel);
                shopButton.onClick.AddListener(OpenPanel);
            }
            if (closeButton != null)
            {
                closeButton.onClick.RemoveListener(ClosePanel);
                closeButton.onClick.AddListener(ClosePanel);
            }
            if (refreshButton != null)
            {
                refreshButton.onClick.RemoveListener(RefreshFromServer);
                refreshButton.onClick.AddListener(RefreshFromServer);
            }
            if (tabShopButton != null)
            {
                tabShopButton.onClick.RemoveAllListeners();
                tabShopButton.onClick.AddListener(() => SwitchTab(ShopTab.Shop));
            }
            if (tabInventoryButton != null)
            {
                tabInventoryButton.onClick.RemoveAllListeners();
                tabInventoryButton.onClick.AddListener(() => SwitchTab(ShopTab.Inventory));
            }
            if (tabRewardsButton != null)
            {
                tabRewardsButton.onClick.RemoveAllListeners();
                tabRewardsButton.onClick.AddListener(() => SwitchTab(ShopTab.Rewards));
            }
            if (tabMarketButton != null)
            {
                tabMarketButton.onClick.RemoveAllListeners();
                tabMarketButton.onClick.AddListener(() => SwitchTab(ShopTab.Market));
            }
            if (guestSignInButton != null)
            {
                guestSignInButton.onClick.RemoveListener(OnGuestSignInClicked);
                guestSignInButton.onClick.AddListener(OnGuestSignInClicked);
            }

            KaplaoEconomyService.EconomyUpdated += OnEconomyUpdated;
            LanguagePreference.Changed += OnLanguageChanged;
        }

        void OnDisable()
        {
            requestEpoch++;
            isLoading = false;
            isMarketLoading = false;
            isBusyAction = false;
            if (shopButton != null) shopButton.onClick.RemoveListener(OpenPanel);
            if (closeButton != null) closeButton.onClick.RemoveListener(ClosePanel);
            if (refreshButton != null) refreshButton.onClick.RemoveListener(RefreshFromServer);
            if (guestSignInButton != null) guestSignInButton.onClick.RemoveListener(OnGuestSignInClicked);
            KaplaoEconomyService.EconomyUpdated -= OnEconomyUpdated;
            LanguagePreference.Changed -= OnLanguageChanged;
        }

        void OnLanguageChanged()
        {
            if (this == null)
                return;

            if (!string.IsNullOrEmpty(activeStatusKey))
                SetRawStatus(GameLocalization.Format(activeStatusKey, activeStatusArgs));

            RefreshSellOverlayStaticLabels();
            if (sellOverlayRoot != null && sellOverlayRoot.activeSelf && sellOverlayTargetItem != null)
            {
                UpdateSellOverlayTargetTexts(sellOverlayTargetItem, resetPriceInput: false);
                UpdateSellOverlayFeePreview();
            }

            UpdateBalanceHeader();
            if (panelRoot != null && panelRoot.activeSelf)
            {
                if (PlayerSession.IsLoggedIn)
                    RebuildActiveTab();
            }
        }

        void Update()
        {
            if (panelRoot == null || !panelRoot.activeSelf)
                return;

            if (activeTab == ShopTab.Rewards)
                TickRewardsTimers();

            if (!string.IsNullOrEmpty(pendingBuyListingId) && Time.unscaledTime > pendingBuyExpireAt)
            {
                ClearPendingBuyConfirm();
            }
        }

        public void OpenPanel()
        {
            TryAutoWireMissingRefs();
            if (panelRoot == null)
                return;

            HideSellOverlay();
            KaplaoUiAnimator.ShowPanel(panelRoot, PanelAnimStyle.PopScale, 0.14f);
            UpdateBalanceHeader();
            RefreshAuthStateAndRender();

            if (PlayerSession.IsLoggedIn)
                RefreshFromServer();
        }

        public void ClosePanel()
        {
            HideSellOverlay();
            ClearPendingBuyConfirm();
            if (panelRoot != null)
                KaplaoUiAnimator.HidePanel(panelRoot, PanelAnimStyle.Fade, 0.12f);
        }

        public void ClosePanelImmediate()
        {
            HideSellOverlay();
            ClearPendingBuyConfirm();
            if (panelRoot != null && panelRoot.activeSelf)
                panelRoot.SetActive(false);
        }

        void OnGuestSignInClicked()
        {
            ClosePanelImmediate();
            if (mainMenu == null)
                mainMenu = FindFirstObjectByType<MainMenuUI>();
            mainMenu?.ShowSettingsPanel();
        }

        void OnEconomyUpdated()
        {
            UpdateBalanceHeader();
            if (panelRoot != null && panelRoot.activeSelf && PlayerSession.IsLoggedIn)
                RebuildActiveTab();
        }

        void SwitchTab(ShopTab tab)
        {
            HideSellOverlay();
            ClearPendingBuyConfirm();
            activeTab = tab;
            UpdateTabButtonStyles();
            RebuildActiveTab();

            if ((tab == ShopTab.Market || tab == ShopTab.Inventory) && PlayerSession.IsLoggedIn)
            {
                if (tab == ShopTab.Market || cachedMarketResponse == null)
                    RefreshMarketListings();
            }
        }

        void RefreshFromServer()
        {
            if (!PlayerSession.IsLoggedIn || isLoading)
            {
                RefreshAuthStateAndRender();
                return;
            }

            int epoch = requestEpoch;
            isLoading = true;
            SetStatusKey("Loading shop data...");
            KaplaoEconomyService.FetchOverview(
                onSuccess: _ =>
                {
                    if (this == null || epoch != requestEpoch) return;
                    isLoading = false;
                    SetStatus(string.Empty);
                    RefreshAuthStateAndRender();
                },
                onError: err =>
                {
                    if (this == null || epoch != requestEpoch) return;
                    isLoading = false;
                    SetStatus(err);
                    RefreshAuthStateAndRender();
                });

            RefreshMarketListings();
        }

        void RefreshMarketListings()
        {
            if (!PlayerSession.IsLoggedIn || isMarketLoading)
                return;

            int epoch = requestEpoch;
            isMarketLoading = true;
            if (activeTab == ShopTab.Market)
                SetStatusKey("Loading marketplace...");

            KaplaoEconomyService.FetchMarketListings(
                search: null,
                itemType: "all",
                rarity: "all",
                sort: marketSort,
                onSuccess: res =>
                {
                    if (this == null || epoch != requestEpoch) return;
                    isMarketLoading = false;
                    cachedMarketResponse = res;
                    if (panelRoot != null && panelRoot.activeSelf &&
                        (activeTab == ShopTab.Market || activeTab == ShopTab.Inventory))
                    {
                        if (!isLoading)
                            SetStatus(string.Empty);
                        RebuildActiveTab();
                    }
                },
                onError: err =>
                {
                    if (this == null || epoch != requestEpoch) return;
                    isMarketLoading = false;
                    if (panelRoot != null && panelRoot.activeSelf && activeTab == ShopTab.Market)
                    {
                        SetStatus(err);
                        RebuildActiveTab();
                    }
                });
        }

        void RefreshAuthStateAndRender()
        {
            bool signedIn = PlayerSession.IsLoggedIn;
            if (guestNoticeRoot != null)
                guestNoticeRoot.SetActive(!signedIn);
            if (tabsRow != null)
                tabsRow.SetActive(signedIn);
            if (scrollRect != null)
                scrollRect.gameObject.SetActive(signedIn);
            if (refreshButton != null)
                refreshButton.gameObject.SetActive(signedIn);

            UpdateBalanceHeader();
            UpdateTabButtonStyles();

            if (signedIn)
            {
                if (panelRoot != null && panelRoot.activeSelf)
                    RebuildActiveTab();
            }
            else
            {
                SetStatus(string.Empty);
            }
        }

        void UpdateBalanceHeader()
        {
            if (balanceLabel != null)
                balanceLabel.text = PlayerSession.IsLoggedIn
                    ? KaplaoEconomyService.FormatKc(KaplaoEconomyService.CachedBalance)
                    : "0 KC";
        }

        void UpdateTabButtonStyles()
        {
            StyleTabButton(tabShopButton, activeTab == ShopTab.Shop);
            StyleTabButton(tabInventoryButton, activeTab == ShopTab.Inventory);
            StyleTabButton(tabRewardsButton, activeTab == ShopTab.Rewards);
            StyleTabButton(tabMarketButton, activeTab == ShopTab.Market);
        }

        static void StyleTabButton(Button btn, bool selected)
        {
            if (btn == null) return;
            btn.transition = Selectable.Transition.None;

            Color bgNormal = selected ? KaplaoUiTheme.TokenAccentPrimary : KaplaoUiTheme.TokenBgVoid;
            Color bgHover = selected ? KaplaoUiTheme.TokenAccentPrimaryHover : KaplaoUiTheme.TokenSurfaceRaised;
            Color bgPress = selected ? KaplaoUiTheme.TokenAccentPrimary : KaplaoUiTheme.TokenSurfacePanel;
            Color textColor = selected ? KaplaoUiTheme.TokenTextOnAccent : KaplaoUiTheme.TokenTextMuted;

            Image img = btn.targetGraphic as Image ?? btn.GetComponent<Image>();
            if (img != null)
            {
                img.sprite = KaplaoUiSprites.Rect(2);
                img.type = Image.Type.Sliced;
                img.pixelsPerUnitMultiplier = 1f;
                img.color = bgNormal;
            }

            KaplaoUiStyler.EnsureChildBorder(btn.transform, 2, 2, KaplaoUiTheme.TokenInkBorder);
            KaplaoUiStyler.RemoveHardShadow(btn.gameObject);

            TextMeshProUGUI lbl = btn.GetComponentInChildren<TextMeshProUGUI>(true);
            if (lbl != null)
            {
                lbl.color = textColor;
                lbl.fontSize = 15f;
                lbl.fontStyle |= FontStyles.Bold;
                lbl.alignment = TextAlignmentOptions.Center;
                lbl.raycastTarget = false;
                Shadow s = lbl.GetComponent<Shadow>();
                if (s != null) Destroy(s);
            }

            UiButtonLeanScale scale = btn.GetComponent<UiButtonLeanScale>() ?? btn.gameObject.AddComponent<UiButtonLeanScale>();
            scale.SetButtonColors(bgNormal, bgHover, bgPress, KaplaoUiTheme.TokenInkBorder);
            scale.SetScale(1.02f, 0.97f);
            scale.SetPressDisplacement(false);
            scale.SetShadow(null, Vector2.zero, enabled: false);
            if (lbl != null)
                scale.SetManagedLabel(lbl, textColor);
        }

        void SetStatusKey(string key, params object[] args)
        {
            activeStatusKey = key;
            activeStatusArgs = args;
            SetRawStatus(string.IsNullOrEmpty(key) ? string.Empty : GameLocalization.Format(key, args));
        }

        void SetStatus(string text)
        {
            activeStatusKey = null;
            activeStatusArgs = null;
            SetRawStatus(text);
        }

        void SetRawStatus(string text)
        {
            if (statusLabel != null)
                statusLabel.text = text ?? string.Empty;
        }

        void ClearSpawnedCards()
        {
            dailyCountdownSubtitle = null;
            dailyClaimButton = null;
            dailyClaimButtonText = null;
            dailyNextClaimUtc = null;
            dailyCanClaim = false;
            socialButtons.Clear();
            pendingBuyButton = null;
            pendingBuyButtonText = null;

            for (int i = 0; i < spawnedCards.Count; i++)
            {
                if (spawnedCards[i] != null)
                    Destroy(spawnedCards[i]);
            }
            spawnedCards.Clear();
        }

        void RebuildActiveTab()
        {
            if (listContent == null)
                return;

            if (listContent.TryGetComponent(out VerticalLayoutGroup vlg))
            {
                vlg.spacing = 0f;
                vlg.padding = new RectOffset(0, 0, 0, 0);
            }

            ClearSpawnedCards();
            KaplaoEconomyOverview overview = KaplaoEconomyService.CachedOverview;

            if (overview == null)
            {
                CreateInfoCard(
                    GameLocalization.Get("Loading shop..."),
                    GameLocalization.Get("Connecting to Kaplao server for catalog and balance."));
                return;
            }

            switch (activeTab)
            {
                case ShopTab.Shop:
                    BuildShopCards(overview);
                    break;
                case ShopTab.Inventory:
                    BuildInventoryCards(overview);
                    break;
                case ShopTab.Rewards:
                    BuildRewardsCards(overview);
                    break;
                case ShopTab.Market:
                    BuildMarketCards(overview);
                    break;
            }

            if (scrollRect != null)
                scrollRect.verticalNormalizedPosition = 1f;
        }

        void BuildShopCards(KaplaoEconomyOverview overview)
        {
            KaplaoShopCatalogItem[] catalog = overview.catalog ?? Array.Empty<KaplaoShopCatalogItem>();
            if (catalog.Length == 0)
            {
                CreateInfoCard(
                    GameLocalization.Get("Shop is empty"),
                    GameLocalization.Get("Admin has not added items to the official shop yet."));
                return;
            }

            for (int i = 0; i < catalog.Length; i++)
            {
                KaplaoShopCatalogItem item = catalog[i];
                if (item == null) continue;
                Color rarityCol = GetRarityColor(item.rarity);
                long price = item.shopPrice ?? 0L;
                bool canAfford = overview.balance >= price && !isBusyAction;
                string typeText = LocalizeType(item.itemType);
                string ownedBadge = item.ownedCount > 0
                    ? " | " + GameLocalization.Format("In inventory (x{0})", item.ownedCount)
                    : string.Empty;
                string subtitle = $"{typeText}{ownedBadge}";
                if (!string.IsNullOrWhiteSpace(item.description))
                    subtitle += $" - {item.description}";

                CreateActionCard(
                    title: item.displayName ?? string.Empty,
                    subtitle: subtitle,
                    badgeText: LocalizeRarity(item.rarity),
                    accentColor: rarityCol,
                    priceOrTagText: KaplaoEconomyService.FormatKc(price),
                    priceColor: KaplaoUiTheme.TokenAccentPrimary,
                    buttonText: overview.balance >= price
                        ? GameLocalization.Get("Buy")
                        : GameLocalization.Get("Not enough KC"),
                    buttonVariant: overview.balance >= price ? KaplaoButtonVariant.Primary : KaplaoButtonVariant.Ghost,
                    interactable: canAfford,
                    onClick: () => OnBuyClicked(item));
            }
        }

        void BuildInventoryCards(KaplaoEconomyOverview overview)
        {
            KaplaoInventoryItem[] items = overview.inventory ?? Array.Empty<KaplaoInventoryItem>();
            if (items.Length == 0)
            {
                CreateInfoCard(
                    GameLocalization.Get("Inventory is empty"),
                    GameLocalization.Get("Buy skins or nickname presets in the Shop tab or claim rewards!"));
                return;
            }

            Color activeCol = KaplaoUiTheme.TokenAccentPrimary;
            Color greenCol = KaplaoUiTheme.TokenAccentSuccess;
            Color orangeCol = KaplaoUiTheme.RarityLegendary;
            Color mutedCol = KaplaoUiTheme.TokenTextMuted;

            for (int i = 0; i < items.Length; i++)
            {
                KaplaoInventoryItem inv = items[i];
                if (inv == null) continue;
                Color rarityCol = GetRarityColor(inv.rarity);
                string shortId = !string.IsNullOrEmpty(inv.id) && inv.id.Length >= 8 ? inv.id.Substring(0, 8) : (inv.id ?? string.Empty);
                bool isListed = string.Equals(inv.status, "listed", StringComparison.OrdinalIgnoreCase);
                bool isOwned = string.Equals(inv.status, "owned", StringComparison.OrdinalIgnoreCase);
                string typeLabel = LocalizeType(inv.itemType);

                if (isListed)
                {
                    string listedBadge = GameLocalization.Get("LISTED ON MARKET");
                    string activeListingId = FindActiveListingIdForInventory(inv.id);
                    CreateActionCard(
                        title: inv.displayName ?? string.Empty,
                        subtitle: $"{typeLabel} | {listedBadge} | #{shortId}",
                        badgeText: listedBadge,
                        accentColor: orangeCol,
                        priceOrTagText: listedBadge,
                        priceColor: orangeCol,
                        buttonText: GameLocalization.Get("Delist"),
                        buttonVariant: KaplaoButtonVariant.Danger,
                        interactable: !isBusyAction,
                        onClick: () => OnCancelMarketListingClicked(activeListingId, inv.id, inv.displayName));
                    continue;
                }

                string statusText = isOwned || string.IsNullOrWhiteSpace(inv.status)
                    ? GameLocalization.Get("Inventory Status Owned")
                    : inv.status.ToUpperInvariant();
                bool showSell = isOwned && inv.isTradeable;

                if (inv.itemType == "nickname_preset")
                {
                    bool isEquipped = string.Equals(
                        overview.equippedNicknamePreset,
                        inv.targetKey,
                        StringComparison.OrdinalIgnoreCase);
                    bool canEquip = isOwned && !isBusyAction;

                    CreateActionCard(
                        title: inv.displayName ?? string.Empty,
                        subtitle: $"{typeLabel} | {statusText} | #{shortId}",
                        badgeText: LocalizeRarity(inv.rarity),
                        accentColor: isEquipped ? greenCol : rarityCol,
                        priceOrTagText: isEquipped ? GameLocalization.Get("Inventory Active") : statusText,
                        priceColor: isEquipped ? greenCol : mutedCol,
                        buttonText: isEquipped ? GameLocalization.Get("Unequip") : GameLocalization.Get("Equip"),
                        buttonVariant: isEquipped ? KaplaoButtonVariant.Secondary : KaplaoButtonVariant.Success,
                        interactable: canEquip,
                        onClick: () => OnEquipPresetClicked(isEquipped ? "none" : inv.targetKey),
                        secondaryButtonText: showSell ? GameLocalization.Get("Sell") : null,
                        secondaryButtonVariant: KaplaoButtonVariant.Primary,
                        secondaryInteractable: showSell && !isBusyAction,
                        onSecondaryClick: showSell ? () => OpenSellOverlay(inv) : (Action)null);
                }
                else
                {
                    string skinAvail = GameLocalization.Get("Available in Settings -> Skins");
                    CreateActionCard(
                        title: inv.displayName ?? string.Empty,
                        subtitle: $"{typeLabel} | {statusText} | {skinAvail}",
                        badgeText: LocalizeRarity(inv.rarity),
                        accentColor: rarityCol,
                        priceOrTagText: statusText,
                        priceColor: activeCol,
                        buttonText: GameLocalization.Get("Open Settings"),
                        buttonVariant: KaplaoButtonVariant.Secondary,
                        interactable: true,
                        onClick: () =>
                        {
                            ClosePanelImmediate();
                            mainMenu?.ShowSettingsPanel();
                        },
                        secondaryButtonText: showSell ? GameLocalization.Get("Sell") : null,
                        secondaryButtonVariant: KaplaoButtonVariant.Primary,
                        secondaryInteractable: showSell && !isBusyAction,
                        onSecondaryClick: showSell ? () => OpenSellOverlay(inv) : (Action)null);
                }
            }
        }

        void BuildMarketCards(KaplaoEconomyOverview overview)
        {
            CreateMarketFilterBar();

            if (isMarketLoading && cachedMarketResponse == null)
            {
                CreateInfoCard(
                    GameLocalization.Get("Loading marketplace..."),
                    GameLocalization.Get("Fetching active player listings and market prices."));
                return;
            }

            KaplaoMarketListing[] allListings = cachedMarketResponse?.listings ?? Array.Empty<KaplaoMarketListing>();
            var filtered = new List<KaplaoMarketListing>(allListings.Length);
            for (int i = 0; i < allListings.Length; i++)
            {
                KaplaoMarketListing l = allListings[i];
                if (l == null) continue;
                if (!string.Equals(marketTypeFilter, "all", StringComparison.OrdinalIgnoreCase) &&
                    !string.Equals(l.itemType, marketTypeFilter, StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }
                filtered.Add(l);
            }

            if (string.Equals(marketSort, "newest", StringComparison.OrdinalIgnoreCase))
            {
                filtered.Sort((a, b) => string.Compare(b.createdAt, a.createdAt, StringComparison.Ordinal));
            }
            else
            {
                filtered.Sort((a, b) =>
                {
                    int c = a.price.CompareTo(b.price);
                    return c != 0 ? c : string.Compare(b.createdAt, a.createdAt, StringComparison.Ordinal);
                });
            }

            if (filtered.Count == 0)
            {
                CreateInfoCard(
                    GameLocalization.Get("No listings yet"),
                    GameLocalization.Get("You can list your item for sale in the Inventory tab!"));
                return;
            }

            var statsMap = cachedMarketResponse?.priceStatsByItemId;
            for (int i = 0; i < filtered.Count; i++)
            {
                KaplaoMarketListing listing = filtered[i];
                Color rarityCol = GetRarityColor(listing.rarity);
                bool isMine = listing.isMine;

                string typeText = LocalizeType(listing.itemType, shortLabel: true);
                string sellerNick = string.IsNullOrWhiteSpace(listing.sellerNickname)
                    ? GameLocalization.Get("Player Fallback")
                    : listing.sellerNickname;
                string statsPart = string.Empty;
                if (statsMap != null && !string.IsNullOrEmpty(listing.itemId) &&
                    statsMap.TryGetValue(listing.itemId, out KaplaoMarketPriceStats st) && st != null)
                {
                    if (st.avgSoldPrice.HasValue)
                        statsPart = " | " + GameLocalization.Format("Market Avg {0}", KaplaoEconomyService.FormatKc(st.avgSoldPrice.Value));
                    else if (st.floorPrice.HasValue)
                        statsPart = " | " + GameLocalization.Format("Market Floor {0}", KaplaoEconomyService.FormatKc(st.floorPrice.Value));
                }

                string sellerLabel = GameLocalization.Format("Market Seller", sellerNick);
                string youSuffix = isMine ? GameLocalization.Get("Market Seller You") : string.Empty;
                string subtitle = $"{typeText} | {sellerLabel}{youSuffix}{statsPart}";
                if (isMine)
                {
                    CreateActionCard(
                        title: listing.displayName ?? string.Empty,
                        subtitle: subtitle,
                        badgeText: LocalizeRarity(listing.rarity),
                        accentColor: rarityCol,
                        priceOrTagText: KaplaoEconomyService.FormatKc(listing.price),
                        priceColor: KaplaoUiTheme.TokenAccentPrimary,
                        buttonText: GameLocalization.Get("Delist"),
                        buttonVariant: KaplaoButtonVariant.Danger,
                        interactable: !isBusyAction,
                        onClick: () => OnCancelMarketListingClicked(listing.id, listing.inventoryItemId, listing.displayName));
                    continue;
                }

                bool canAfford = overview.balance >= listing.price && !isBusyAction;
                bool isPending = string.Equals(pendingBuyListingId, listing.id, StringComparison.Ordinal) &&
                                 Time.unscaledTime <= pendingBuyExpireAt;

                string btnText = !canAfford
                    ? GameLocalization.Get("Not enough KC")
                    : isPending
                        ? GameLocalization.Format("Confirm Buy ({0} KC)", listing.price)
                        : GameLocalization.Get("Buy");
                KaplaoButtonVariant btnVariant = !canAfford
                    ? KaplaoButtonVariant.Ghost
                    : isPending
                        ? KaplaoButtonVariant.Success
                        : KaplaoButtonVariant.Primary;

                CardHandles handles = default;
                handles = CreateActionCard(
                    title: listing.displayName ?? string.Empty,
                    subtitle: subtitle,
                    badgeText: LocalizeRarity(listing.rarity),
                    accentColor: rarityCol,
                    priceOrTagText: KaplaoEconomyService.FormatKc(listing.price),
                    priceColor: KaplaoUiTheme.TokenAccentPrimary,
                    buttonText: btnText,
                    buttonVariant: btnVariant,
                    interactable: canAfford,
                    onClick: () => OnMarketBuyButtonClicked(listing, handles.actionButton, handles.actionButtonText));

                if (isPending)
                {
                    pendingBuyButton = handles.actionButton;
                    pendingBuyButtonText = handles.actionButtonText;
                }
            }
        }

        void CreateMarketFilterBar()
        {
            GameObject bar = new GameObject("MarketFilterBar", typeof(RectTransform), typeof(Image), typeof(LayoutElement), typeof(HorizontalLayoutGroup));
            bar.transform.SetParent(listContent, false);
            spawnedCards.Add(bar);

            LayoutElement le = bar.GetComponent<LayoutElement>();
            le.minHeight = 48f;
            le.preferredHeight = 48f;
            le.flexibleWidth = 1f;

            Image bg = bar.GetComponent<Image>();
            bg.sprite = KaplaoUiSprites.Rect(0);
            bg.type = Image.Type.Sliced;
            bg.color = KaplaoUiTheme.TokenBgVoid;
            bg.raycastTarget = false;

            KaplaoUiStyler.EnsureRowDivider(bar.transform, KaplaoUiTheme.TokenInkDivider);

            HorizontalLayoutGroup hlg = bar.GetComponent<HorizontalLayoutGroup>();
            hlg.spacing = 8f;
            hlg.padding = new RectOffset(12, 12, 8, 8);
            hlg.childAlignment = TextAnchor.MiddleLeft;
            hlg.childControlWidth = true;
            hlg.childControlHeight = true;
            hlg.childForceExpandWidth = false;
            hlg.childForceExpandHeight = true;

            CreateFilterButton(bar.transform, GameLocalization.Get("Filter All"), string.Equals(marketTypeFilter, "all", StringComparison.Ordinal), 76f, () =>
            {
                marketTypeFilter = "all";
                ClearPendingBuyConfirm();
                RebuildActiveTab();
            });
            CreateFilterButton(bar.transform, GameLocalization.Get("Filter Skins"), string.Equals(marketTypeFilter, "skin", StringComparison.Ordinal), 92f, () =>
            {
                marketTypeFilter = "skin";
                ClearPendingBuyConfirm();
                RebuildActiveTab();
            });
            CreateFilterButton(bar.transform, GameLocalization.Get("Filter Nicknames"), string.Equals(marketTypeFilter, "nickname_preset", StringComparison.Ordinal), 92f, () =>
            {
                marketTypeFilter = "nickname_preset";
                ClearPendingBuyConfirm();
                RebuildActiveTab();
            });

            string sortLabel = string.Equals(marketSort, "newest", StringComparison.Ordinal)
                ? GameLocalization.Get("Sort: Newest")
                : GameLocalization.Get("Sort: Cheapest");
            CreateFilterButton(bar.transform, sortLabel, false, 152f, () =>
            {
                marketSort = string.Equals(marketSort, "price_asc", StringComparison.Ordinal) ? "newest" : "price_asc";
                ClearPendingBuyConfirm();
                RefreshMarketListings();
                RebuildActiveTab();
            });

            GameObject spacer = new GameObject("Spacer", typeof(RectTransform), typeof(LayoutElement));
            spacer.transform.SetParent(bar.transform, false);
            spacer.GetComponent<LayoutElement>().flexibleWidth = 1f;

            CreateFilterButton(bar.transform, isMarketLoading ? "..." : GameLocalization.Get("Refresh"), false, 110f, () =>
            {
                ClearPendingBuyConfirm();
                RefreshMarketListings();
                RebuildActiveTab();
            });
        }

        void CreateFilterButton(Transform parent, string label, bool active, float width, Action onClick)
        {
            GameObject btnObj = new GameObject("FilterBtn_" + label, typeof(RectTransform), typeof(Image), typeof(Button), typeof(LayoutElement));
            btnObj.transform.SetParent(parent, false);

            LayoutElement le = btnObj.GetComponent<LayoutElement>();
            le.minWidth = width;
            le.preferredWidth = width;
            le.flexibleWidth = 0f;

            TextMeshProUGUI lbl = CreateChildText(btnObj.transform, "Text", label, 12f, FontStyles.Bold,
                active ? KaplaoUiTheme.TokenTextOnAccent : KaplaoUiTheme.TokenTextPrimary,
                Vector2.zero, Vector2.one, new Vector2(4f, 0f), new Vector2(-4f, 0f));
            lbl.alignment = TextAlignmentOptions.Center;

            Button btn = btnObj.GetComponent<Button>();
            if (active)
            {
                btn.transition = Selectable.Transition.None;
                Image bg = btnObj.GetComponent<Image>();
                bg.sprite = KaplaoUiSprites.Rect(2);
                bg.type = Image.Type.Sliced;
                bg.color = KaplaoUiTheme.TokenSurfacePaper;
                KaplaoUiStyler.EnsureChildBorder(btnObj.transform, 2, 2, KaplaoUiTheme.TokenInkBorder);
                UiButtonLeanScale scale = btnObj.AddComponent<UiButtonLeanScale>();
                scale.SetButtonColors(KaplaoUiTheme.TokenSurfacePaper, Color.white, KaplaoUiTheme.TokenSurfacePaper, KaplaoUiTheme.TokenInkBorder);
                scale.SetScale(1.02f, 0.97f);
                scale.SetPressDisplacement(false);
                scale.SetManagedLabel(lbl, KaplaoUiTheme.TokenTextOnAccent);
            }
            else
            {
                KaplaoUiStyler.StyleButton(btn, KaplaoButtonVariant.Secondary, forceReplaceSprite: true);
            }
            btn.onClick.AddListener(() => onClick?.Invoke());
        }

        void BuildRewardsCards(KaplaoEconomyOverview overview)
        {
            KaplaoDailyStatus daily = overview.daily ?? new KaplaoDailyStatus();
            dailyStreak = daily.streak;
            dailyNextRewardAmount = daily.nextRewardAmount;
            dailyNextClaimUtc = ParseIsoUtc(daily.nextClaimAt);
            dailyCanClaim = daily.canClaim;

            bool dailyReady = dailyCanClaim || (dailyNextClaimUtc.HasValue && dailyNextClaimUtc.Value <= DateTime.UtcNow);
            string dailySub = dailyReady
                ? GameLocalization.Format("Daily Streak Ready", daily.streak, KaplaoEconomyService.FormatKc(daily.nextRewardAmount))
                : GameLocalization.Format("Daily Streak Waiting", daily.streak);

            var dailyCard = CreateActionCard(
                title: GameLocalization.Get("Daily Bonus Title"),
                subtitle: dailySub,
                badgeText: GameLocalization.Format("Daily Day Badge", Math.Min(7, daily.streak + (dailyReady ? 1 : 0))),
                accentColor: KaplaoUiTheme.RarityLegendary,
                priceOrTagText: $"+{KaplaoEconomyService.FormatKc(daily.nextRewardAmount)}",
                priceColor: KaplaoUiTheme.TokenAccentPrimary,
                buttonText: dailyReady
                    ? GameLocalization.Format("Claim Amount {0}", daily.nextRewardAmount)
                    : GameLocalization.Get("Timer Placeholder"),
                buttonVariant: dailyReady ? KaplaoButtonVariant.Success : KaplaoButtonVariant.Ghost,
                interactable: dailyReady && !isBusyAction,
                onClick: OnClaimDailyClicked);

            dailyCountdownSubtitle = dailyCard.subtitleText;
            dailyClaimButton = dailyCard.actionButton;
            dailyClaimButtonText = dailyCard.actionButtonText;

            KaplaoSocialQuestsSet quests = overview.socialQuests ?? new KaplaoSocialQuestsSet();
            AddSocialCard("discord", GameLocalization.Get("Discord Quest Title"), quests.discord, KaplaoUiTheme.RarityEpic);
            AddSocialCard("telegram", GameLocalization.Get("Telegram Quest Title"), quests.telegram, KaplaoUiTheme.RarityRare);
            AddSocialCard("youtube", GameLocalization.Get("YouTube Quest Title"), quests.youtube, KaplaoUiTheme.TokenAccentDanger);

            TickRewardsTimers();
        }

        void AddSocialCard(string platformKey, string title, KaplaoSocialQuest quest, Color accent)
        {
            if (quest == null || string.IsNullOrWhiteSpace(quest.url))
                return;

            string claimedText = GameLocalization.Get("Claimed");
            var card = CreateActionCard(
                title: title,
                subtitle: GameLocalization.Get("Social Quest Subtitle"),
                badgeText: platformKey.ToUpperInvariant(),
                accentColor: quest.claimed ? KaplaoUiTheme.TokenAccentSuccess : accent,
                priceOrTagText: quest.claimed ? claimedText : $"+{KaplaoEconomyService.FormatKc(quest.reward)}",
                priceColor: quest.claimed
                    ? KaplaoUiTheme.TokenAccentSuccess
                    : KaplaoUiTheme.TokenAccentPrimary,
                buttonText: quest.claimed ? claimedText : GameLocalization.Get("Open Link"),
                buttonVariant: quest.claimed ? KaplaoButtonVariant.Ghost : KaplaoButtonVariant.Primary,
                interactable: !quest.claimed && !isBusyAction,
                onClick: () => OnSocialButtonClicked(platformKey, quest));

            socialButtons[platformKey] = (card.actionButton, card.actionButtonText, quest);
        }

        void TickRewardsTimers()
        {
            if (dailyClaimButton != null && dailyClaimButtonText != null && dailyCountdownSubtitle != null)
            {
                bool ready = dailyCanClaim || (dailyNextClaimUtc.HasValue && dailyNextClaimUtc.Value <= DateTime.UtcNow);
                if (ready)
                {
                    dailyCountdownSubtitle.text = GameLocalization.Format(
                        "Daily Streak Ready",
                        dailyStreak,
                        KaplaoEconomyService.FormatKc(dailyNextRewardAmount));
                    dailyClaimButtonText.text = GameLocalization.Format("Claim Amount {0}", dailyNextRewardAmount);
                    dailyClaimButton.interactable = !isBusyAction;
                }
                else if (dailyNextClaimUtc.HasValue)
                {
                    TimeSpan rem = dailyNextClaimUtc.Value - DateTime.UtcNow;
                    if (rem < TimeSpan.Zero) rem = TimeSpan.Zero;
                    string clock = $"{(int)rem.TotalHours:00}:{rem.Minutes:00}:{rem.Seconds:00}";
                    dailyCountdownSubtitle.text = GameLocalization.Format("Daily Streak Timer", dailyStreak, clock);
                    dailyClaimButtonText.text = clock;
                    dailyClaimButton.interactable = false;
                }
                else
                {
                    dailyCountdownSubtitle.text = GameLocalization.Format("Daily Streak Waiting", dailyStreak);
                    dailyClaimButtonText.text = GameLocalization.Get("Timer Placeholder");
                    dailyClaimButton.interactable = false;
                }
            }

            foreach (var kv in socialButtons)
            {
                string key = kv.Key;
                Button btn = kv.Value.btn;
                TextMeshProUGUI lbl = kv.Value.label;
                KaplaoSocialQuest quest = kv.Value.quest;
                if (btn == null || lbl == null || quest == null || quest.claimed)
                    continue;

                if (socialCheckReadyAt.TryGetValue(key, out float readyAt))
                {
                    float left = readyAt - Time.unscaledTime;
                    if (left > 0f)
                    {
                        int sec = Mathf.CeilToInt(left);
                        lbl.text = GameLocalization.Format("Checking Seconds", sec);
                        btn.interactable = false;
                    }
                    else
                    {
                        lbl.text = GameLocalization.Format("Claim Amount {0}", quest.reward);
                        btn.interactable = !isBusyAction;
                    }
                }
            }
        }

        void OnBuyClicked(KaplaoShopCatalogItem item)
        {
            if (isBusyAction || item == null) return;
            int epoch = requestEpoch;
            isBusyAction = true;
            string itemName = item.displayName ?? item.targetKey ?? string.Empty;
            SetStatusKey("Buying Item Status", itemName);
            RebuildActiveTab();

            KaplaoEconomyService.BuyItem(
                item.id,
                onSuccess: res =>
                {
                    if (this == null || epoch != requestEpoch) return;
                    isBusyAction = false;
                    SetStatus(string.Empty);
                    if (panelRoot != null && panelRoot.activeSelf)
                        RebuildActiveTab();
                    long nextBal = res != null ? res.newBalance : KaplaoEconomyService.CachedBalance;
                    KaplaoUiToast.ShowSuccess(GameLocalization.Format("Bought Item Toast", itemName, KaplaoEconomyService.FormatKc(nextBal)));
                },
                onError: err =>
                {
                    if (this == null || epoch != requestEpoch) return;
                    isBusyAction = false;
                    SetStatus(err);
                    KaplaoUiToast.ShowError(err);
                    if (panelRoot != null && panelRoot.activeSelf)
                        RebuildActiveTab();
                });
        }

        void OnEquipPresetClicked(string presetName)
        {
            if (isBusyAction) return;
            int epoch = requestEpoch;
            isBusyAction = true;
            SetStatusKey("Applying Preset Status");
            RebuildActiveTab();

            KaplaoEconomyService.EquipPreset(
                presetName,
                onSuccess: res =>
                {
                    if (this == null || epoch != requestEpoch) return;
                    isBusyAction = false;
                    SetStatus(string.Empty);
                    string appliedPreset = res != null ? res.nicknamePreset : presetName;
                    KaplaoUiToast.ShowSuccess(
                        string.IsNullOrWhiteSpace(appliedPreset) || appliedPreset == "none"
                            ? GameLocalization.Get("Preset Unequipped Toast")
                            : GameLocalization.Format("Preset Equipped Toast", appliedPreset));
                    if (panelRoot != null && panelRoot.activeSelf)
                        RebuildActiveTab();
                },
                onError: err =>
                {
                    if (this == null || epoch != requestEpoch) return;
                    isBusyAction = false;
                    SetStatus(err);
                    KaplaoUiToast.ShowError(err);
                    if (panelRoot != null && panelRoot.activeSelf)
                        RebuildActiveTab();
                });
        }

        void OnClaimDailyClicked()
        {
            if (isBusyAction) return;
            int epoch = requestEpoch;
            isBusyAction = true;
            SetStatusKey("Claiming Daily Status");
            RebuildActiveTab();

            KaplaoEconomyService.ClaimDaily(
                onSuccess: res =>
                {
                    if (this == null || epoch != requestEpoch) return;
                    isBusyAction = false;
                    SetStatus(string.Empty);
                    if (panelRoot != null && panelRoot.activeSelf)
                        RebuildActiveTab();
                    long reward = res != null ? res.rewardAmount : dailyNextRewardAmount;
                    int streak = res != null ? res.streak : dailyStreak;
                    KaplaoUiToast.ShowSuccess(GameLocalization.Format("Claimed Daily Toast", KaplaoEconomyService.FormatKc(reward), streak));
                },
                onError: err =>
                {
                    if (this == null || epoch != requestEpoch) return;
                    isBusyAction = false;
                    SetStatus(err);
                    KaplaoUiToast.ShowError(err);
                    if (panelRoot != null && panelRoot.activeSelf)
                        RebuildActiveTab();
                });
        }

        void OnSocialButtonClicked(string platformKey, KaplaoSocialQuest quest)
        {
            if (isBusyAction || quest == null || quest.claimed)
                return;

            if (!socialCheckReadyAt.TryGetValue(platformKey, out float readyAt))
            {
                Application.OpenURL(quest.url);
                socialCheckReadyAt[platformKey] = Time.unscaledTime + 5f;
                TickRewardsTimers();
                return;
            }

            if (Time.unscaledTime < readyAt)
                return;

            int epoch = requestEpoch;
            isBusyAction = true;
            SetStatusKey("Checking Reward Status", platformKey);
            RebuildActiveTab();

            KaplaoEconomyService.ClaimSocial(
                platformKey,
                onSuccess: res =>
                {
                    if (this == null || epoch != requestEpoch) return;
                    isBusyAction = false;
                    SetStatus(string.Empty);
                    if (panelRoot != null && panelRoot.activeSelf)
                        RebuildActiveTab();
                    long reward = res != null ? res.rewardAmount : quest.reward;
                    KaplaoUiToast.ShowSuccess(GameLocalization.Format("Claimed Social Toast", KaplaoEconomyService.FormatKc(reward), platformKey));
                },
                onError: err =>
                {
                    if (this == null || epoch != requestEpoch) return;
                    isBusyAction = false;
                    SetStatus(err);
                    KaplaoUiToast.ShowError(err);
                    if (panelRoot != null && panelRoot.activeSelf)
                        RebuildActiveTab();
                });
        }

        struct CardHandles
        {
            public TextMeshProUGUI subtitleText;
            public Button actionButton;
            public TextMeshProUGUI actionButtonText;
        }

        void CreateInfoCard(string title, string subtitle)
        {
            GameObject card = new GameObject("ShopInfoCard", typeof(RectTransform), typeof(Image), typeof(LayoutElement));
            card.transform.SetParent(listContent, false);
            spawnedCards.Add(card);

            LayoutElement le = card.GetComponent<LayoutElement>();
            le.minHeight = 72f;
            le.preferredHeight = 72f;
            le.flexibleWidth = 1f;

            KaplaoUiStyler.StyleCardRow(card, forceReplaceSprite: true);

            TextMeshProUGUI t = CreateChildText(card.transform, "Title", title, 16f, FontStyles.Bold,
                KaplaoUiTheme.TokenTextPrimary,
                new Vector2(0f, 0.5f), new Vector2(1f, 1f), new Vector2(16f, 0f), new Vector2(-16f, -6f));
            t.alignment = TextAlignmentOptions.MidlineLeft;

            TextMeshProUGUI s = CreateChildText(card.transform, "Subtitle", subtitle, 12f, FontStyles.Normal,
                KaplaoUiTheme.TokenTextMuted,
                new Vector2(0f, 0f), new Vector2(1f, 0.52f), new Vector2(16f, 6f), new Vector2(-16f, 0f));
            s.alignment = TextAlignmentOptions.MidlineLeft;
        }

        CardHandles CreateActionCard(
            string title,
            string subtitle,
            string badgeText,
            Color accentColor,
            string priceOrTagText,
            Color priceColor,
            string buttonText,
            KaplaoButtonVariant buttonVariant,
            bool interactable,
            Action onClick,
            string secondaryButtonText = null,
            KaplaoButtonVariant secondaryButtonVariant = KaplaoButtonVariant.Secondary,
            bool secondaryInteractable = true,
            Action onSecondaryClick = null)
        {
            bool hasSecondary = !string.IsNullOrEmpty(secondaryButtonText);
            float rightReserve = hasSecondary ? -356f : -248f;

            GameObject card = new GameObject("ShopItemCard", typeof(RectTransform), typeof(Image), typeof(LayoutElement));
            card.transform.SetParent(listContent, false);
            spawnedCards.Add(card);

            LayoutElement le = card.GetComponent<LayoutElement>();
            le.minHeight = 72f;
            le.preferredHeight = 72f;
            le.flexibleWidth = 1f;

            // Flat full-width row with 2px bottom divider (#2E2E36), zero nested borders, zero left stripe
            KaplaoUiStyler.StyleCardRow(card, forceReplaceSprite: true);

            // Sharp 0px Rarity Tag
            GameObject rBadge = new GameObject("RarityBadge", typeof(RectTransform), typeof(Image));
            rBadge.transform.SetParent(card.transform, false);
            Image rbImg = rBadge.GetComponent<Image>();
            rbImg.sprite = KaplaoUiSprites.Rect(0);
            rbImg.type = Image.Type.Sliced;
            rbImg.color = KaplaoUiTheme.TokenBgVoid;
            rbImg.raycastTarget = false;
            KaplaoUiStyler.EnsureChildBorder(rBadge.transform, 0, 2, accentColor);

            RectTransform rbRt = rBadge.GetComponent<RectTransform>();
            rbRt.anchorMin = new Vector2(0f, 1f);
            rbRt.anchorMax = new Vector2(0f, 1f);
            rbRt.pivot = new Vector2(0f, 1f);
            rbRt.anchoredPosition = new Vector2(16f, -10f);
            rbRt.sizeDelta = new Vector2(96f, 22f);

            TextMeshProUGUI rbTmp = CreateChildText(rBadge.transform, "BadgeLabel", (badgeText ?? string.Empty).ToUpperInvariant(), 12f, FontStyles.Bold,
                accentColor, Vector2.zero, Vector2.one, new Vector2(4f, 0f), new Vector2(-4f, 0f));
            rbTmp.alignment = TextAlignmentOptions.Center;
            rbTmp.enableAutoSizing = true;
            rbTmp.fontSizeMax = 12f;
            rbTmp.fontSizeMin = 9f;
            rbTmp.textWrappingMode = TextWrappingModes.NoWrap;
            rbTmp.overflowMode = TextOverflowModes.Ellipsis;

            // Title (16f Bold)
            TextMeshProUGUI titleTmp = CreateChildText(card.transform, "Title", title, 16f, FontStyles.Bold,
                KaplaoUiTheme.TokenTextPrimary,
                new Vector2(0f, 0.5f), new Vector2(1f, 1f), new Vector2(122f, 2f), new Vector2(rightReserve, -8f));
            titleTmp.alignment = TextAlignmentOptions.MidlineLeft;
            titleTmp.textWrappingMode = TextWrappingModes.NoWrap;
            titleTmp.overflowMode = TextOverflowModes.Ellipsis;

            // Subtitle (12f Muted)
            TextMeshProUGUI subTmp = CreateChildText(card.transform, "Subtitle", subtitle, 12f, FontStyles.Normal,
                KaplaoUiTheme.TokenTextMuted,
                new Vector2(0f, 0f), new Vector2(1f, 0.48f), new Vector2(16f, 8f), new Vector2(rightReserve, 0f));
            subTmp.alignment = TextAlignmentOptions.MidlineLeft;
            subTmp.overflowMode = TextOverflowModes.Ellipsis;

            // Price / Status tag (14f Bold)
            TextMeshProUGUI priceTmp = CreateChildText(card.transform, "PriceText", priceOrTagText, 14f, FontStyles.Bold,
                priceColor,
                new Vector2(1f, 0.5f), new Vector2(1f, 0.5f), Vector2.zero, Vector2.zero);
            RectTransform pRt = priceTmp.GetComponent<RectTransform>();
            pRt.pivot = new Vector2(1f, 0.5f);
            pRt.anchoredPosition = new Vector2(hasSecondary ? -246f : -154f, 0f);
            pRt.sizeDelta = new Vector2(96f, 30f);
            priceTmp.alignment = TextAlignmentOptions.MidlineRight;

            if (hasSecondary)
            {
                GameObject secBtnObj = new GameObject("SecondaryActionButton", typeof(RectTransform), typeof(Image), typeof(Button));
                secBtnObj.transform.SetParent(card.transform, false);
                RectTransform sbRt = secBtnObj.GetComponent<RectTransform>();
                sbRt.anchorMin = new Vector2(1f, 0.5f);
                sbRt.anchorMax = new Vector2(1f, 0.5f);
                sbRt.pivot = new Vector2(1f, 0.5f);
                sbRt.anchoredPosition = new Vector2(-130f, 0f);
                sbRt.sizeDelta = new Vector2(106f, 36f);

                TextMeshProUGUI secLbl = CreateChildText(secBtnObj.transform, "Text", secondaryButtonText, 14f, FontStyles.Bold,
                    KaplaoUiTheme.TokenTextPrimary, Vector2.zero, Vector2.one, new Vector2(6f, 0f), new Vector2(-6f, 0f));
                secLbl.alignment = TextAlignmentOptions.Center;

                Button secBtn = secBtnObj.GetComponent<Button>();
                KaplaoUiStyler.StyleButton(secBtn, secondaryButtonVariant, forceReplaceSprite: true);
                secBtn.interactable = secondaryInteractable;
                if (onSecondaryClick != null)
                    secBtn.onClick.AddListener(() => onSecondaryClick());
            }

            // Primary Action Button
            GameObject btnObj = new GameObject("ActionButton", typeof(RectTransform), typeof(Image), typeof(Button));
            btnObj.transform.SetParent(card.transform, false);
            RectTransform bRt = btnObj.GetComponent<RectTransform>();
            bRt.anchorMin = new Vector2(1f, 0.5f);
            bRt.anchorMax = new Vector2(1f, 0.5f);
            bRt.pivot = new Vector2(1f, 0.5f);
            bRt.anchoredPosition = new Vector2(-14f, 0f);
            bRt.sizeDelta = new Vector2(hasSecondary ? 108f : 132f, 36f);

            TextMeshProUGUI btnLbl = CreateChildText(btnObj.transform, "Text", buttonText, 14f, FontStyles.Bold,
                KaplaoUiTheme.TokenTextPrimary, Vector2.zero, Vector2.one, new Vector2(6f, 0f), new Vector2(-6f, 0f));
            btnLbl.alignment = TextAlignmentOptions.Center;

            Button btn = btnObj.GetComponent<Button>();
            KaplaoUiStyler.StyleButton(btn, buttonVariant, forceReplaceSprite: true);
            btn.interactable = interactable;
            if (onClick != null)
                btn.onClick.AddListener(() => onClick());

            return new CardHandles
            {
                subtitleText = subTmp,
                actionButton = btn,
                actionButtonText = btnLbl
            };
        }

        string FindActiveListingIdForInventory(string inventoryItemId)
        {
            if (string.IsNullOrWhiteSpace(inventoryItemId) || cachedMarketResponse?.listings == null)
                return null;

            for (int i = 0; i < cachedMarketResponse.listings.Length; i++)
            {
                KaplaoMarketListing l = cachedMarketResponse.listings[i];
                if (l != null && string.Equals(l.inventoryItemId, inventoryItemId, StringComparison.OrdinalIgnoreCase))
                    return l.id;
            }
            return null;
        }

        void ClearPendingBuyConfirm()
        {
            if (pendingBuyButton != null && pendingBuyButtonText != null)
            {
                pendingBuyButtonText.text = GameLocalization.Get("Buy");
                KaplaoUiStyler.StyleButton(pendingBuyButton, KaplaoButtonVariant.Primary, forceReplaceSprite: true);
            }
            pendingBuyListingId = null;
            pendingBuyExpireAt = 0f;
            pendingBuyButton = null;
            pendingBuyButtonText = null;
        }

        void OnMarketBuyButtonClicked(KaplaoMarketListing listing, Button btn, TextMeshProUGUI lbl)
        {
            if (isBusyAction || listing == null)
                return;

            bool alreadyPending = string.Equals(pendingBuyListingId, listing.id, StringComparison.Ordinal) &&
                                 Time.unscaledTime <= pendingBuyExpireAt;

            if (!alreadyPending)
            {
                ClearPendingBuyConfirm();
                pendingBuyListingId = listing.id;
                pendingBuyExpireAt = Time.unscaledTime + 4f;
                pendingBuyButton = btn;
                pendingBuyButtonText = lbl;
                if (lbl != null)
                    lbl.text = GameLocalization.Format("Confirm Buy ({0} KC)", listing.price);
                if (btn != null)
                    KaplaoUiStyler.StyleButton(btn, KaplaoButtonVariant.Success, forceReplaceSprite: true);
                return;
            }

            ClearPendingBuyConfirm();
            int epoch = requestEpoch;
            isBusyAction = true;
            string listingName = listing.displayName ?? string.Empty;
            SetStatusKey("Buying Item Status", listingName);
            RebuildActiveTab();

            KaplaoEconomyService.BuyMarketListing(
                listing.id,
                onSuccess: res =>
                {
                    if (this == null || epoch != requestEpoch) return;
                    isBusyAction = false;
                    SetStatus(string.Empty);
                    long nextBal = res?.buyerNewBalance ?? res?.newBalance ?? KaplaoEconomyService.CachedBalance;
                    KaplaoUiToast.ShowSuccess(GameLocalization.Format("Bought Market Toast", listingName, KaplaoEconomyService.FormatKc(nextBal)));
                    RefreshMarketListings();
                    if (panelRoot != null && panelRoot.activeSelf)
                        RebuildActiveTab();
                },
                onError: err =>
                {
                    if (this == null || epoch != requestEpoch) return;
                    isBusyAction = false;
                    SetStatus(err);
                    KaplaoUiToast.ShowError(err);
                    if (panelRoot != null && panelRoot.activeSelf)
                        RebuildActiveTab();
                });
        }

        void OnCancelMarketListingClicked(string listingId, string inventoryItemId, string displayName)
        {
            if (isBusyAction)
                return;

            int epoch = requestEpoch;
            isBusyAction = true;
            string safeName = displayName ?? string.Empty;
            SetStatusKey("Delisting Status", safeName);
            RebuildActiveTab();

            Action<KaplaoMarketActionResult> onSuccess = _ =>
            {
                if (this == null || epoch != requestEpoch) return;
                isBusyAction = false;
                SetStatus(string.Empty);
                KaplaoUiToast.ShowSuccess(GameLocalization.Format("Delisted Toast", safeName));
                RefreshMarketListings();
                if (panelRoot != null && panelRoot.activeSelf)
                    RebuildActiveTab();
            };
            Action<string> onError = err =>
            {
                if (this == null || epoch != requestEpoch) return;
                isBusyAction = false;
                SetStatus(err);
                KaplaoUiToast.ShowError(err);
                if (panelRoot != null && panelRoot.activeSelf)
                    RebuildActiveTab();
            };

            if (!string.IsNullOrWhiteSpace(listingId))
                KaplaoEconomyService.CancelMarketListing(listingId, onSuccess, onError);
            else
                KaplaoEconomyService.CancelMarketListingByInventoryItem(inventoryItemId, onSuccess, onError);
        }

        void OpenSellOverlay(KaplaoInventoryItem item)
        {
            if (item == null || panelRoot == null)
                return;

            EnsureSellOverlay();
            RefreshSellOverlayStaticLabels();
            sellOverlayTargetItem = item;
            UpdateSellOverlayTargetTexts(item, resetPriceInput: true);
            UpdateSellOverlayFeePreview();
            sellOverlayRoot.SetActive(true);
            sellOverlayRoot.transform.SetAsLastSibling();
        }

        void UpdateSellOverlayTargetTexts(KaplaoInventoryItem item, bool resetPriceInput)
        {
            if (item == null)
                return;

            KaplaoEconomyOverview overview = KaplaoEconomyService.CachedOverview;
            KaplaoMarketSettings mktSettings = cachedMarketResponse?.marketSettings ?? overview?.marketSettings ?? new KaplaoMarketSettings();
            int minPrice = Math.Max(1, mktSettings.minPrice);

            if (sellOverlayItemLabel != null)
                sellOverlayItemLabel.text = $"{item.displayName} ({LocalizeRarity(item.rarity)})";

            long suggestedPrice = Math.Max(minPrice, 100);
            string statsLine = GameLocalization.Format("Sell Stats Min Fee", KaplaoEconomyService.FormatKc(minPrice), mktSettings.feePercent);
            if (cachedMarketResponse?.priceStatsByItemId != null &&
                !string.IsNullOrEmpty(item.itemId) &&
                cachedMarketResponse.priceStatsByItemId.TryGetValue(item.itemId, out KaplaoMarketPriceStats stats) &&
                stats != null)
            {
                string floorStr = stats.floorPrice.HasValue ? KaplaoEconomyService.FormatKc(stats.floorPrice.Value) : "-";
                string avgStr = stats.avgSoldPrice.HasValue ? KaplaoEconomyService.FormatKc(stats.avgSoldPrice.Value) : "-";
                statsLine = GameLocalization.Format("Sell Stats Market", floorStr, avgStr);
                if (stats.floorPrice.HasValue)
                    suggestedPrice = Math.Max(minPrice, stats.floorPrice.Value);
                else if (stats.avgSoldPrice.HasValue)
                    suggestedPrice = Math.Max(minPrice, stats.avgSoldPrice.Value);
            }

            if (sellOverlayStatsLabel != null)
                sellOverlayStatsLabel.text = statsLine;

            if (resetPriceInput && sellOverlayPriceInput != null)
                sellOverlayPriceInput.text = suggestedPrice.ToString();
        }

        void RefreshSellOverlayStaticLabels()
        {
            if (sellOverlayTitleLabel != null)
                sellOverlayTitleLabel.text = GameLocalization.Get("Sell Modal Title");
            if (sellOverlayPlaceholderLabel != null)
                sellOverlayPlaceholderLabel.text = GameLocalization.Get("Sell Price Placeholder");
            if (sellOverlayCancelLabel != null)
                sellOverlayCancelLabel.text = GameLocalization.Get("Action Cancel");
            if (sellOverlayConfirmLabel != null)
                sellOverlayConfirmLabel.text = GameLocalization.Get("Sell Confirm Button");
        }

        void HideSellOverlay()
        {
            sellOverlayTargetItem = null;
            if (sellOverlayRoot != null)
                sellOverlayRoot.SetActive(false);
        }

        void EnsureSellOverlay()
        {
            if (sellOverlayRoot != null || panelRoot == null)
                return;

            TMP_FontAsset uiFont = ResolveUiFont();

            sellOverlayRoot = new GameObject("MarketSellOverlay", typeof(RectTransform), typeof(Image));
            sellOverlayRoot.transform.SetParent(panelRoot.transform, false);
            RectTransform rootRt = sellOverlayRoot.GetComponent<RectTransform>();
            rootRt.anchorMin = Vector2.zero;
            rootRt.anchorMax = Vector2.one;
            rootRt.offsetMin = Vector2.zero;
            rootRt.offsetMax = Vector2.zero;
            Image dim = sellOverlayRoot.GetComponent<Image>();
            KaplaoUiStyler.StyleBackdrop(dim);

            GameObject modal = new GameObject("SellDialog", typeof(RectTransform), typeof(Image));
            modal.transform.SetParent(sellOverlayRoot.transform, false);
            RectTransform mRt = modal.GetComponent<RectTransform>();
            mRt.anchorMin = new Vector2(0.5f, 0.5f);
            mRt.anchorMax = new Vector2(0.5f, 0.5f);
            mRt.pivot = new Vector2(0.5f, 0.5f);
            mRt.sizeDelta = new Vector2(460f, 300f);
            KaplaoUiStyler.StylePanel(modal, withShadow: true, withHeaderGlow: false, forceReplaceSprite: true);

            sellOverlayTitleLabel = CreateChildText(modal.transform, "Title", GameLocalization.Get("Sell Modal Title"), 24f, FontStyles.Bold,
                KaplaoUiTheme.TokenTextPrimary,
                new Vector2(0f, 1f), new Vector2(1f, 1f), new Vector2(24f, -52f), new Vector2(-24f, -14f));
            sellOverlayTitleLabel.alignment = TextAlignmentOptions.MidlineLeft;

            sellOverlayItemLabel = CreateChildText(modal.transform, "ItemLabel", string.Empty, 16f, FontStyles.Bold,
                KaplaoUiTheme.TokenAccentPrimary,
                new Vector2(0f, 1f), new Vector2(1f, 1f), new Vector2(24f, -86f), new Vector2(-24f, -54f));
            sellOverlayItemLabel.alignment = TextAlignmentOptions.MidlineLeft;

            sellOverlayStatsLabel = CreateChildText(modal.transform, "StatsLabel", string.Empty, 12f, FontStyles.Normal,
                KaplaoUiTheme.TokenTextMuted,
                new Vector2(0f, 1f), new Vector2(1f, 1f), new Vector2(24f, -112f), new Vector2(-24f, -88f));
            sellOverlayStatsLabel.alignment = TextAlignmentOptions.MidlineLeft;

            // Price InputField
            GameObject inputObj = new GameObject("PriceInput", typeof(RectTransform), typeof(Image), typeof(TMP_InputField));
            inputObj.transform.SetParent(modal.transform, false);
            RectTransform inRt = inputObj.GetComponent<RectTransform>();
            inRt.anchorMin = new Vector2(0f, 1f);
            inRt.anchorMax = new Vector2(1f, 1f);
            inRt.pivot = new Vector2(0.5f, 1f);
            inRt.offsetMin = new Vector2(24f, -166f);
            inRt.offsetMax = new Vector2(-24f, -122f);

            GameObject textArea = new GameObject("Text Area", typeof(RectTransform), typeof(RectMask2D));
            textArea.transform.SetParent(inputObj.transform, false);
            RectTransform taRt = textArea.GetComponent<RectTransform>();
            taRt.anchorMin = Vector2.zero;
            taRt.anchorMax = Vector2.one;
            taRt.offsetMin = new Vector2(12f, 4f);
            taRt.offsetMax = new Vector2(-12f, -4f);

            sellOverlayPlaceholderLabel = CreateChildText(textArea.transform, "Placeholder", GameLocalization.Get("Sell Price Placeholder"), 14f, FontStyles.Normal,
                KaplaoUiTheme.TokenTextMuted,
                Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            sellOverlayPlaceholderLabel.alignment = TextAlignmentOptions.MidlineLeft;

            TextMeshProUGUI inputTextTmp = CreateChildText(textArea.transform, "Text", string.Empty, 14f, FontStyles.Bold,
                KaplaoUiTheme.TokenTextPrimary, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            inputTextTmp.alignment = TextAlignmentOptions.MidlineLeft;
            if (uiFont != null)
            {
                sellOverlayPlaceholderLabel.font = uiFont;
                inputTextTmp.font = uiFont;
            }

            sellOverlayPriceInput = inputObj.GetComponent<TMP_InputField>();
            sellOverlayPriceInput.textViewport = taRt;
            sellOverlayPriceInput.textComponent = inputTextTmp;
            sellOverlayPriceInput.placeholder = sellOverlayPlaceholderLabel;
            sellOverlayPriceInput.contentType = TMP_InputField.ContentType.IntegerNumber;
            sellOverlayPriceInput.characterLimit = 8;
            KaplaoUiStyler.StyleInputField(sellOverlayPriceInput, forceReplaceSprite: true);
            sellOverlayPriceInput.onValueChanged.AddListener(_ => UpdateSellOverlayFeePreview());

            sellOverlayFeeLabel = CreateChildText(modal.transform, "FeePreview", string.Empty, 14f, FontStyles.Bold,
                KaplaoUiTheme.TokenAccentSuccess,
                new Vector2(0f, 1f), new Vector2(1f, 1f), new Vector2(24f, -212f), new Vector2(-24f, -176f));
            sellOverlayFeeLabel.alignment = TextAlignmentOptions.MidlineLeft;

            // Cancel & Confirm Buttons (1 Primary CTA in modal)
            GameObject cancelObj = new GameObject("CancelSellButton", typeof(RectTransform), typeof(Image), typeof(Button));
            cancelObj.transform.SetParent(modal.transform, false);
            RectTransform cRt = cancelObj.GetComponent<RectTransform>();
            cRt.anchorMin = new Vector2(0f, 0f);
            cRt.anchorMax = new Vector2(0.48f, 0f);
            cRt.offsetMin = new Vector2(24f, 20f);
            cRt.offsetMax = new Vector2(-6f, 60f);
            sellOverlayCancelLabel = CreateChildText(cancelObj.transform, "Text", GameLocalization.Get("Action Cancel"), 14f, FontStyles.Bold,
                KaplaoUiTheme.TokenTextPrimary, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            sellOverlayCancelLabel.alignment = TextAlignmentOptions.Center;
            Button cancelBtn = cancelObj.GetComponent<Button>();
            KaplaoUiStyler.StyleButton(cancelBtn, KaplaoButtonVariant.Secondary, forceReplaceSprite: true);
            cancelBtn.onClick.AddListener(HideSellOverlay);

            GameObject okObj = new GameObject("ConfirmSellButton", typeof(RectTransform), typeof(Image), typeof(Button));
            okObj.transform.SetParent(modal.transform, false);
            RectTransform oRt = okObj.GetComponent<RectTransform>();
            oRt.anchorMin = new Vector2(0.52f, 0f);
            oRt.anchorMax = new Vector2(1f, 0f);
            oRt.offsetMin = new Vector2(6f, 20f);
            oRt.offsetMax = new Vector2(-24f, 60f);
            sellOverlayConfirmLabel = CreateChildText(okObj.transform, "Text", GameLocalization.Get("Sell Confirm Button"), 14f, FontStyles.Bold,
                KaplaoUiTheme.TokenTextOnAccent, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            sellOverlayConfirmLabel.alignment = TextAlignmentOptions.Center;
            sellOverlayConfirmButton = okObj.GetComponent<Button>();
            KaplaoUiStyler.StyleButton(sellOverlayConfirmButton, KaplaoButtonVariant.Primary, forceReplaceSprite: true);
            sellOverlayConfirmButton.onClick.AddListener(OnConfirmSellOverlayClicked);

            sellOverlayRoot.SetActive(false);
        }

        void UpdateSellOverlayFeePreview()
        {
            if (sellOverlayFeeLabel == null || sellOverlayPriceInput == null)
                return;

            KaplaoEconomyOverview overview = KaplaoEconomyService.CachedOverview;
            KaplaoMarketSettings mktSettings = cachedMarketResponse?.marketSettings ?? overview?.marketSettings ?? new KaplaoMarketSettings();
            int minPrice = Math.Max(1, mktSettings.minPrice);
            int feePercent = Math.Clamp(mktSettings.feePercent, 0, 50);

            if (!long.TryParse(sellOverlayPriceInput.text?.Trim(), out long price) || price < minPrice || price > 10000000L)
            {
                sellOverlayFeeLabel.color = KaplaoUiTheme.RarityLegendary;
                sellOverlayFeeLabel.text = GameLocalization.Format("Sell Price Range", minPrice);
                if (sellOverlayConfirmButton != null)
                    sellOverlayConfirmButton.interactable = false;
                return;
            }

            long feeAmount = (price * feePercent) / 100L;
            long payout = price - feeAmount;
            sellOverlayFeeLabel.color = KaplaoUiTheme.TokenAccentSuccess;
            sellOverlayFeeLabel.text = GameLocalization.Format("Sell Fee Preview", feePercent, feeAmount, KaplaoEconomyService.FormatKc(payout));
            if (sellOverlayConfirmButton != null)
                sellOverlayConfirmButton.interactable = !isBusyAction;
        }

        void OnConfirmSellOverlayClicked()
        {
            if (isBusyAction || sellOverlayTargetItem == null || sellOverlayPriceInput == null)
                return;

            KaplaoEconomyOverview overview = KaplaoEconomyService.CachedOverview;
            KaplaoMarketSettings mktSettings = cachedMarketResponse?.marketSettings ?? overview?.marketSettings ?? new KaplaoMarketSettings();
            int minPrice = Math.Max(1, mktSettings.minPrice);

            if (!long.TryParse(sellOverlayPriceInput.text?.Trim(), out long price) || price < minPrice || price > 10000000L)
            {
                KaplaoUiToast.ShowWarning(GameLocalization.Format("Sell Min Warning", minPrice));
                return;
            }

            KaplaoInventoryItem target = sellOverlayTargetItem;
            string targetName = target.displayName ?? target.targetKey ?? string.Empty;
            int epoch = requestEpoch;
            isBusyAction = true;
            SetStatusKey("Listing Status", targetName);
            HideSellOverlay();
            RebuildActiveTab();

            KaplaoEconomyService.CreateMarketListing(
                target.id,
                price,
                onSuccess: res =>
                {
                    if (this == null || epoch != requestEpoch) return;
                    isBusyAction = false;
                    SetStatus(string.Empty);
                    bool unequipped = res != null && res.unequippedPreset;
                    KaplaoUiToast.ShowSuccess(
                        unequipped
                            ? GameLocalization.Format("Listed Unequipped Toast", targetName, KaplaoEconomyService.FormatKc(price))
                            : GameLocalization.Format("Listed Toast", targetName, KaplaoEconomyService.FormatKc(price)));
                    RefreshMarketListings();
                    if (panelRoot != null && panelRoot.activeSelf)
                        RebuildActiveTab();
                },
                onError: err =>
                {
                    if (this == null || epoch != requestEpoch) return;
                    isBusyAction = false;
                    SetStatus(err);
                    KaplaoUiToast.ShowError(err);
                    if (panelRoot != null && panelRoot.activeSelf)
                        RebuildActiveTab();
                });
        }

        TMP_FontAsset ResolveUiFont()
        {
            if (balanceLabel != null && balanceLabel.font != null)
                return balanceLabel.font;
            if (statusLabel != null && statusLabel.font != null)
                return statusLabel.font;
            TextMeshProUGUI fallback = GetComponentInChildren<TextMeshProUGUI>(true);
            return fallback != null ? fallback.font : null;
        }

        TextMeshProUGUI CreateChildText(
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
            GameObject obj = new GameObject(name, typeof(RectTransform), typeof(TextMeshProUGUI));
            obj.transform.SetParent(parent, false);
            RectTransform rt = obj.GetComponent<RectTransform>();
            rt.anchorMin = anchorMin;
            rt.anchorMax = anchorMax;
            rt.offsetMin = offsetMin;
            rt.offsetMax = offsetMax;

            TextMeshProUGUI tmp = obj.GetComponent<TextMeshProUGUI>();
            TMP_FontAsset uiFont = ResolveUiFont();
            if (uiFont != null)
                tmp.font = uiFont;
            tmp.text = text;
            tmp.fontSize = fontSize;
            tmp.fontStyle = style;
            tmp.color = color;
            tmp.raycastTarget = false;
            return tmp;
        }

        static string LocalizeType(string itemType, bool shortLabel = false)
        {
            bool isSkin = string.Equals(itemType, "skin", StringComparison.OrdinalIgnoreCase);
            if (shortLabel)
                return GameLocalization.Get(isSkin ? "Skin Short" : "Preset Short");

            return GameLocalization.Get(isSkin ? "Runner Skin" : "Nickname Preset");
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
            return KaplaoUiTheme.GetRarityColor(rarity);
        }

        static DateTime? ParseIsoUtc(string raw)
        {
            if (string.IsNullOrWhiteSpace(raw))
                return null;
            if (DateTime.TryParse(raw, null, System.Globalization.DateTimeStyles.RoundtripKind, out DateTime dt))
                return dt.ToUniversalTime();
            return null;
        }

        void TryAutoWireMissingRefs()
        {
            Canvas canvas = GetComponentInParent<Canvas>() ?? FindFirstObjectByType<Canvas>();
            if (canvas == null)
                return;

            Transform root = canvas.transform;
            if (shopButton == null)
            {
                shopButton = (root.Find("MainPanel/MainMenuButtonsGroup/ShopButton") ??
                              root.Find("MainPanel/ShopButton"))?.GetComponent<Button>();
            }
            if (panelRoot == null)
                panelRoot = root.Find("ShopPanel")?.gameObject;

            if (panelRoot == null)
                return;

            Transform p = panelRoot.transform;
            if (balanceLabel == null)
                balanceLabel = p.Find("Header/BalancePill/BalanceText")?.GetComponent<TextMeshProUGUI>();
            if (refreshButton == null)
                refreshButton = p.Find("Header/RefreshButton")?.GetComponent<Button>();
            if (closeButton == null)
                closeButton = p.Find("Header/CloseButton")?.GetComponent<Button>();
            if (tabsRow == null)
                tabsRow = p.Find("TabsRow")?.gameObject;
            if (tabShopButton == null)
                tabShopButton = p.Find("TabsRow/TabShopButton")?.GetComponent<Button>();
            if (tabInventoryButton == null)
                tabInventoryButton = p.Find("TabsRow/TabInventoryButton")?.GetComponent<Button>();
            if (tabRewardsButton == null)
                tabRewardsButton = p.Find("TabsRow/TabRewardsButton")?.GetComponent<Button>();
            if (tabMarketButton == null)
                tabMarketButton = p.Find("TabsRow/TabMarketButton")?.GetComponent<Button>();
            if (tabMarketButton == null && tabsRow != null)
            {
                Button templateTab = tabRewardsButton ?? tabShopButton;
                if (templateTab != null)
                {
                    GameObject cloned = Instantiate(templateTab.gameObject, tabsRow.transform, false);
                    cloned.name = "TabMarketButton";
                    TextMeshProUGUI clonedLbl = cloned.GetComponentInChildren<TextMeshProUGUI>(true);
                    if (clonedLbl != null)
                    {
                        clonedLbl.text = GameLocalization.Get("Marketplace");
                        LocalizedText loc = clonedLbl.GetComponent<LocalizedText>() ?? clonedLbl.gameObject.AddComponent<LocalizedText>();
                        loc.SetKey("Marketplace");
                    }
                    tabMarketButton = cloned.GetComponent<Button>();
                }
            }
            if (scrollRect == null)
                scrollRect = p.Find("ShopScrollView")?.GetComponent<ScrollRect>();
            if (listContent == null)
                listContent = p.Find("ShopScrollView/Viewport/Content");
            if (guestNoticeRoot == null)
                guestNoticeRoot = p.Find("GuestNoticePanel")?.gameObject;
            if (guestSignInButton == null)
                guestSignInButton = p.Find("GuestNoticePanel/SignInButton")?.GetComponent<Button>();
            if (statusLabel == null)
                statusLabel = p.Find("StatusLabel")?.GetComponent<TextMeshProUGUI>();
        }
    }
}
