using System;
using System.Collections.Generic;
using KaplaoGames.Shared;
using KaplaoGames.UI.Animation;
using KaplaoGames.UI.Theme;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace KaplaoGames.UI
{
    /// <summary>
    /// Modern KapCoins Shop, Inventory & Rewards modal panel in MainMenu.
    /// Styled in Deep Slate + Electric Cyan to match BrowseLevelsPanel.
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
        MainMenuUI mainMenu;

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
        TextMeshProUGUI sellOverlayItemLabel;
        TextMeshProUGUI sellOverlayStatsLabel;
        TMP_InputField sellOverlayPriceInput;
        TextMeshProUGUI sellOverlayFeeLabel;
        Button sellOverlayConfirmButton;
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
        }

        void OnDisable()
        {
            if (shopButton != null) shopButton.onClick.RemoveListener(OpenPanel);
            if (closeButton != null) closeButton.onClick.RemoveListener(ClosePanel);
            if (refreshButton != null) refreshButton.onClick.RemoveListener(RefreshFromServer);
            if (guestSignInButton != null) guestSignInButton.onClick.RemoveListener(OnGuestSignInClicked);
            KaplaoEconomyService.EconomyUpdated -= OnEconomyUpdated;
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
            KaplaoUiAnimator.ShowPanel(panelRoot, PanelAnimStyle.PopScale, 0.24f);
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
                KaplaoUiAnimator.HidePanel(panelRoot, PanelAnimStyle.Fade, 0.16f);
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

            isLoading = true;
            SetStatus("Загрузка данных магазина...");
            KaplaoEconomyService.FetchOverview(
                onSuccess: _ =>
                {
                    isLoading = false;
                    SetStatus(string.Empty);
                    RefreshAuthStateAndRender();
                },
                onError: err =>
                {
                    isLoading = false;
                    SetStatus(err);
                    RefreshAuthStateAndRender();
                });

            RefreshMarketListings();
        }

        void RefreshMarketListings()
        {
            if (isMarketLoading)
                return;

            isMarketLoading = true;
            if (activeTab == ShopTab.Market)
                SetStatus("Загрузка маркетплейса...");

            KaplaoEconomyService.FetchMarketListings(
                search: null,
                itemType: marketTypeFilter,
                rarity: "all",
                sort: marketSort,
                onSuccess: res =>
                {
                    isMarketLoading = false;
                    cachedMarketResponse = res;
                    if (activeTab == ShopTab.Market || activeTab == ShopTab.Inventory)
                    {
                        if (!isLoading)
                            SetStatus(string.Empty);
                        RebuildActiveTab();
                    }
                },
                onError: err =>
                {
                    isMarketLoading = false;
                    if (activeTab == ShopTab.Market)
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
                RebuildActiveTab();
            else
                SetStatus(string.Empty);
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
            KaplaoUiStyler.StyleButton(
                btn,
                selected ? KaplaoButtonVariant.Primary : KaplaoButtonVariant.Secondary,
                forceReplaceSprite: true);
        }

        void SetStatus(string text)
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

            ClearSpawnedCards();
            KaplaoEconomyOverview overview = KaplaoEconomyService.CachedOverview;

            if (overview == null)
            {
                CreateInfoCard("Загрузка магазина...", "Подключаемся к серверу Kaplao для получения каталога и баланса.");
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

            KaplaoUiAnimator.AnimateListStagger(listContent, 0.025f, 0.18f);
        }

        void BuildShopCards(KaplaoEconomyOverview overview)
        {
            KaplaoShopCatalogItem[] catalog = overview.catalog ?? Array.Empty<KaplaoShopCatalogItem>();
            if (catalog.Length == 0)
            {
                CreateInfoCard("Магазин пуст", "Администратор пока не добавил товары в официальный магазин.");
                return;
            }

            for (int i = 0; i < catalog.Length; i++)
            {
                KaplaoShopCatalogItem item = catalog[i];
                Color rarityCol = GetRarityColor(item.rarity);
                long price = item.shopPrice ?? 0L;
                bool canAfford = overview.balance >= price && !isBusyAction;
                string typeText = item.itemType == "skin" ? "Скин раннера" : "Пресет ника";
                string ownedBadge = item.ownedCount > 0 ? $" • В инвентаре (x{item.ownedCount})" : string.Empty;
                string subtitle = $"{typeText}{ownedBadge}";
                if (!string.IsNullOrWhiteSpace(item.description))
                    subtitle += $" — {item.description}";

                CreateActionCard(
                    title: item.displayName,
                    subtitle: subtitle,
                    badgeText: item.rarity.ToUpperInvariant(),
                    accentColor: rarityCol,
                    priceOrTagText: KaplaoEconomyService.FormatKc(price),
                    priceColor: new Color(0xFB / 255f, 0xBF / 255f, 0x24 / 255f, 1f),
                    buttonText: overview.balance >= price ? "Купить" : "Мало KC",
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
                CreateInfoCard("Инвентарь пуст", "Купите скины или пресеты ников во вкладке «Магазин» или заберите награды!");
                return;
            }

            Color cyanCol = new Color(0x38 / 255f, 0xBD / 255f, 0xF8 / 255f, 1f);
            Color greenCol = new Color(0x34 / 255f, 0xD3 / 255f, 0x99 / 255f, 1f);
            Color orangeCol = new Color(0xF5 / 255f, 0x9E / 255f, 0x0B / 255f, 1f);
            Color mutedCol = new Color(0x94 / 255f, 0xA3 / 255f, 0xB8 / 255f, 1f);

            for (int i = 0; i < items.Length; i++)
            {
                KaplaoInventoryItem inv = items[i];
                Color rarityCol = GetRarityColor(inv.rarity);
                string shortId = !string.IsNullOrEmpty(inv.id) && inv.id.Length >= 8 ? inv.id.Substring(0, 8) : inv.id;
                bool isListed = string.Equals(inv.status, "listed", StringComparison.OrdinalIgnoreCase);
                bool isOwned = string.Equals(inv.status, "owned", StringComparison.OrdinalIgnoreCase);

                if (isListed)
                {
                    string typeLabel = inv.itemType == "nickname_preset" ? "Пресет ника" : "Скин раннера";
                    string activeListingId = FindActiveListingIdForInventory(inv.id);
                    CreateActionCard(
                        title: inv.displayName,
                        subtitle: $"{typeLabel} • НА МАРКЕТЕ • #{shortId}",
                        badgeText: "НА МАРКЕТЕ",
                        accentColor: orangeCol,
                        priceOrTagText: "НА МАРКЕТЕ",
                        priceColor: orangeCol,
                        buttonText: "Снять",
                        buttonVariant: KaplaoButtonVariant.Danger,
                        interactable: !isBusyAction,
                        onClick: () => OnCancelMarketListingClicked(activeListingId, inv.id, inv.displayName));
                    continue;
                }

                string statusText = string.IsNullOrWhiteSpace(inv.status) ? "OWNED" : inv.status.ToUpperInvariant();
                bool showSell = isOwned && inv.isTradeable;

                if (inv.itemType == "nickname_preset")
                {
                    bool isEquipped = string.Equals(
                        overview.equippedNicknamePreset,
                        inv.targetKey,
                        StringComparison.OrdinalIgnoreCase);
                    bool canEquip = isOwned && !isBusyAction;

                    CreateActionCard(
                        title: inv.displayName,
                        subtitle: $"Пресет ника • {statusText} • #{shortId}",
                        badgeText: inv.rarity.ToUpperInvariant(),
                        accentColor: isEquipped ? cyanCol : rarityCol,
                        priceOrTagText: isEquipped ? "Активен" : statusText,
                        priceColor: isEquipped ? greenCol : mutedCol,
                        buttonText: isEquipped ? "Снять" : "Надеть",
                        buttonVariant: isEquipped ? KaplaoButtonVariant.Secondary : KaplaoButtonVariant.Success,
                        interactable: canEquip,
                        onClick: () => OnEquipPresetClicked(isEquipped ? "none" : inv.targetKey),
                        secondaryButtonText: showSell ? "Продать" : null,
                        secondaryButtonVariant: KaplaoButtonVariant.Primary,
                        secondaryInteractable: showSell && !isBusyAction,
                        onSecondaryClick: showSell ? () => OpenSellOverlay(inv) : (Action)null);
                }
                else
                {
                    CreateActionCard(
                        title: inv.displayName,
                        subtitle: $"Скин раннера • {statusText} • Доступен в Settings → Skins",
                        badgeText: inv.rarity.ToUpperInvariant(),
                        accentColor: rarityCol,
                        priceOrTagText: statusText,
                        priceColor: cyanCol,
                        buttonText: "В Settings",
                        buttonVariant: KaplaoButtonVariant.Ghost,
                        interactable: true,
                        onClick: () =>
                        {
                            ClosePanelImmediate();
                            mainMenu?.ShowSettingsPanel();
                        },
                        secondaryButtonText: showSell ? "Продать" : null,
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
                CreateInfoCard("Загрузка маркетплейса...", "Получаем актуальные лоты игроков и рыночные цены.");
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
                CreateInfoCard("Лотов пока нет", "Вы можете выставить свой предмет во вкладке «Инвентарь»!");
                return;
            }

            var statsMap = cachedMarketResponse?.priceStatsByItemId;
            for (int i = 0; i < filtered.Count; i++)
            {
                KaplaoMarketListing listing = filtered[i];
                Color rarityCol = GetRarityColor(listing.rarity);
                bool isMine = !string.IsNullOrWhiteSpace(overview.email) &&
                              string.Equals(listing.sellerEmail, overview.email, StringComparison.OrdinalIgnoreCase);

                string typeText = listing.itemType == "skin" ? "Скин" : "Пресет ника";
                string sellerNick = string.IsNullOrWhiteSpace(listing.sellerNickname) ? "Игрок" : listing.sellerNickname;
                string statsPart = string.Empty;
                if (statsMap != null && statsMap.TryGetValue(listing.itemId, out KaplaoMarketPriceStats st) && st != null)
                {
                    if (st.avgSoldPrice.HasValue)
                        statsPart = $" • Средняя: {KaplaoEconomyService.FormatKc(st.avgSoldPrice.Value)}";
                    else if (st.floorPrice.HasValue)
                        statsPart = $" • Мин: {KaplaoEconomyService.FormatKc(st.floorPrice.Value)}";
                }

                string subtitle = $"{typeText} • Продавец: {sellerNick}{(isMine ? " (Вы)" : string.Empty)}{statsPart}";
                if (isMine)
                {
                    CreateActionCard(
                        title: listing.displayName,
                        subtitle: subtitle,
                        badgeText: listing.rarity.ToUpperInvariant(),
                        accentColor: new Color(0x38 / 255f, 0xBD / 255f, 0xF8 / 255f, 1f),
                        priceOrTagText: KaplaoEconomyService.FormatKc(listing.price),
                        priceColor: new Color(0xFB / 255f, 0xBF / 255f, 0x24 / 255f, 1f),
                        buttonText: "Снять",
                        buttonVariant: KaplaoButtonVariant.Danger,
                        interactable: !isBusyAction,
                        onClick: () => OnCancelMarketListingClicked(listing.id, listing.inventoryItemId, listing.displayName));
                    continue;
                }

                bool canAfford = overview.balance >= listing.price && !isBusyAction;
                bool isPending = string.Equals(pendingBuyListingId, listing.id, StringComparison.Ordinal) &&
                                 Time.unscaledTime <= pendingBuyExpireAt;

                string btnText = !canAfford
                    ? "Мало KC"
                    : isPending
                        ? $"Точно? ({listing.price} KC)"
                        : "Купить";
                KaplaoButtonVariant btnVariant = !canAfford
                    ? KaplaoButtonVariant.Ghost
                    : isPending
                        ? KaplaoButtonVariant.Success
                        : KaplaoButtonVariant.Primary;

                CardHandles handles = default;
                handles = CreateActionCard(
                    title: listing.displayName,
                    subtitle: subtitle,
                    badgeText: listing.rarity.ToUpperInvariant(),
                    accentColor: rarityCol,
                    priceOrTagText: KaplaoEconomyService.FormatKc(listing.price),
                    priceColor: new Color(0xFB / 255f, 0xBF / 255f, 0x24 / 255f, 1f),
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
            le.minHeight = 46f;
            le.preferredHeight = 46f;
            le.flexibleWidth = 1f;

            Image bg = bar.GetComponent<Image>();
            bg.sprite = KaplaoUiSprites.RoundedRect(10);
            bg.type = Image.Type.Sliced;
            bg.color = new Color(0x13 / 255f, 0x1B / 255f, 0x2E / 255f, 0.96f);
            bg.raycastTarget = false;

            HorizontalLayoutGroup hlg = bar.GetComponent<HorizontalLayoutGroup>();
            hlg.spacing = 8f;
            hlg.padding = new RectOffset(10, 10, 6, 6);
            hlg.childAlignment = TextAnchor.MiddleLeft;
            hlg.childControlWidth = true;
            hlg.childControlHeight = true;
            hlg.childForceExpandWidth = false;
            hlg.childForceExpandHeight = true;

            CreateFilterButton(bar.transform, "Все", string.Equals(marketTypeFilter, "all", StringComparison.Ordinal), 76f, () =>
            {
                marketTypeFilter = "all";
                ClearPendingBuyConfirm();
                RebuildActiveTab();
            });
            CreateFilterButton(bar.transform, "Скины", string.Equals(marketTypeFilter, "skin", StringComparison.Ordinal), 92f, () =>
            {
                marketTypeFilter = "skin";
                ClearPendingBuyConfirm();
                RebuildActiveTab();
            });
            CreateFilterButton(bar.transform, "Ники", string.Equals(marketTypeFilter, "nickname_preset", StringComparison.Ordinal), 82f, () =>
            {
                marketTypeFilter = "nickname_preset";
                ClearPendingBuyConfirm();
                RebuildActiveTab();
            });

            string sortLabel = string.Equals(marketSort, "newest", StringComparison.Ordinal) ? "Сорт: Новые" : "Сорт: Дешевле";
            CreateFilterButton(bar.transform, sortLabel, true, 152f, () =>
            {
                marketSort = string.Equals(marketSort, "price_asc", StringComparison.Ordinal) ? "newest" : "price_asc";
                ClearPendingBuyConfirm();
                RefreshMarketListings();
                RebuildActiveTab();
            });

            GameObject spacer = new GameObject("Spacer", typeof(RectTransform), typeof(LayoutElement));
            spacer.transform.SetParent(bar.transform, false);
            spacer.GetComponent<LayoutElement>().flexibleWidth = 1f;

            CreateFilterButton(bar.transform, isMarketLoading ? "..." : "Обновить", false, 110f, () =>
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

            TextMeshProUGUI lbl = CreateChildText(btnObj.transform, "Text", label, 13f, FontStyles.Bold,
                Color.white, Vector2.zero, Vector2.one, new Vector2(4f, 0f), new Vector2(-4f, 0f));
            lbl.alignment = TextAlignmentOptions.Center;

            Button btn = btnObj.GetComponent<Button>();
            KaplaoUiStyler.StyleButton(btn, active ? KaplaoButtonVariant.Primary : KaplaoButtonVariant.Secondary, forceReplaceSprite: true);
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
                ? $"Стрик: День {daily.streak}/7 • Доступна награда +{KaplaoEconomyService.FormatKc(daily.nextRewardAmount)}"
                : $"Стрик: День {daily.streak}/7 • Следующая награда скоро";

            var dailyCard = CreateActionCard(
                title: "Ежедневный бонус (Daily Bonus)",
                subtitle: dailySub,
                badgeText: $"ДЕНЬ {Math.Min(7, daily.streak + (dailyReady ? 1 : 0))}/7",
                accentColor: new Color(0xF5 / 255f, 0x9E / 255f, 0x0B / 255f, 1f),
                priceOrTagText: $"+{KaplaoEconomyService.FormatKc(daily.nextRewardAmount)}",
                priceColor: new Color(0xFB / 255f, 0xBF / 255f, 0x24 / 255f, 1f),
                buttonText: dailyReady ? $"Забрать +{daily.nextRewardAmount} KC" : "Таймер...",
                buttonVariant: dailyReady ? KaplaoButtonVariant.Success : KaplaoButtonVariant.Ghost,
                interactable: dailyReady && !isBusyAction,
                onClick: OnClaimDailyClicked);

            dailyCountdownSubtitle = dailyCard.subtitleText;
            dailyClaimButton = dailyCard.actionButton;
            dailyClaimButtonText = dailyCard.actionButtonText;

            KaplaoSocialQuestsSet quests = overview.socialQuests ?? new KaplaoSocialQuestsSet();
            AddSocialCard("discord", "Discord — Сообщество Kaplao", quests.discord, new Color(0x58 / 255f, 0x65 / 255f, 0xF2 / 255f, 1f));
            AddSocialCard("telegram", "Telegram — Новости и обновления", quests.telegram, new Color(0x26 / 255f, 0xA5 / 255f, 0xE4 / 255f, 1f));
            AddSocialCard("youtube", "YouTube — Канал Kaplao", quests.youtube, new Color(0xEF / 255f, 0x44 / 255f, 0x44 / 255f, 1f));

            TickRewardsTimers();
        }

        void AddSocialCard(string platformKey, string title, KaplaoSocialQuest quest, Color accent)
        {
            if (quest == null || string.IsNullOrWhiteSpace(quest.url))
                return;

            var card = CreateActionCard(
                title: title,
                subtitle: "Перейдите по ссылке и заберите одноразовую награду.",
                badgeText: platformKey.ToUpperInvariant(),
                accentColor: quest.claimed ? new Color(0x10 / 255f, 0xB9 / 255f, 0x81 / 255f, 1f) : accent,
                priceOrTagText: quest.claimed ? "Получено ✓" : $"+{KaplaoEconomyService.FormatKc(quest.reward)}",
                priceColor: quest.claimed
                    ? new Color(0x34 / 255f, 0xD3 / 255f, 0x99 / 255f, 1f)
                    : new Color(0xFB / 255f, 0xBF / 255f, 0x24 / 255f, 1f),
                buttonText: quest.claimed ? "Получено ✓" : "Перейти",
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
                    dailyCountdownSubtitle.text =
                        $"Стрик: День {dailyStreak}/7 • Готово к получению: +{KaplaoEconomyService.FormatKc(dailyNextRewardAmount)}";
                    dailyClaimButtonText.text = $"Забрать +{dailyNextRewardAmount} KC";
                    dailyClaimButton.interactable = !isBusyAction;
                }
                else if (dailyNextClaimUtc.HasValue)
                {
                    TimeSpan rem = dailyNextClaimUtc.Value - DateTime.UtcNow;
                    if (rem < TimeSpan.Zero) rem = TimeSpan.Zero;
                    string clock = $"{(int)rem.TotalHours:00}:{rem.Minutes:00}:{rem.Seconds:00}";
                    dailyCountdownSubtitle.text = $"Стрик: День {dailyStreak}/7 • Следующая через {clock}";
                    dailyClaimButtonText.text = clock;
                    dailyClaimButton.interactable = false;
                }
                else
                {
                    dailyCountdownSubtitle.text = $"Стрик: День {dailyStreak}/7 • Ожидание следующей награды";
                    dailyClaimButtonText.text = "Таймер...";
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
                        lbl.text = $"Проверка {sec}с...";
                        btn.interactable = false;
                    }
                    else
                    {
                        lbl.text = $"Забрать +{quest.reward} KC";
                        btn.interactable = !isBusyAction;
                    }
                }
            }
        }

        void OnBuyClicked(KaplaoShopCatalogItem item)
        {
            if (isBusyAction || item == null) return;
            isBusyAction = true;
            SetStatus($"Покупка {item.displayName}...");
            RebuildActiveTab();

            KaplaoEconomyService.BuyItem(
                item.id,
                onSuccess: res =>
                {
                    isBusyAction = false;
                    SetStatus(string.Empty);
                    RebuildActiveTab();
                    KaplaoUiToast.ShowSuccess($"Куплено: {item.displayName}! ({KaplaoEconomyService.FormatKc(res.newBalance)})");
                },
                onError: err =>
                {
                    isBusyAction = false;
                    SetStatus(err);
                    KaplaoUiToast.ShowError(err);
                    RebuildActiveTab();
                });
        }

        void OnEquipPresetClicked(string presetName)
        {
            if (isBusyAction) return;
            isBusyAction = true;
            SetStatus("Применение пресета ника...");
            RebuildActiveTab();

            KaplaoEconomyService.EquipPreset(
                presetName,
                onSuccess: res =>
                {
                    isBusyAction = false;
                    SetStatus(string.Empty);
                    KaplaoUiToast.ShowSuccess(
                        res.nicknamePreset == "none"
                            ? "Пресет ника снят"
                            : $"Пресет «{res.nicknamePreset}» надет!");
                    RebuildActiveTab();
                },
                onError: err =>
                {
                    isBusyAction = false;
                    SetStatus(err);
                    KaplaoUiToast.ShowError(err);
                    RebuildActiveTab();
                });
        }

        void OnClaimDailyClicked()
        {
            if (isBusyAction) return;
            isBusyAction = true;
            SetStatus("Получение ежедневной награды...");
            RebuildActiveTab();

            KaplaoEconomyService.ClaimDaily(
                onSuccess: res =>
                {
                    isBusyAction = false;
                    SetStatus(string.Empty);
                    RebuildActiveTab();
                    KaplaoUiToast.ShowSuccess($"Получено +{KaplaoEconomyService.FormatKc(res.rewardAmount)} (День {res.streak}/7)!");
                },
                onError: err =>
                {
                    isBusyAction = false;
                    SetStatus(err);
                    KaplaoUiToast.ShowError(err);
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

            isBusyAction = true;
            SetStatus($"Проверка награды {platformKey}...");
            RebuildActiveTab();

            KaplaoEconomyService.ClaimSocial(
                platformKey,
                onSuccess: res =>
                {
                    isBusyAction = false;
                    SetStatus(string.Empty);
                    RebuildActiveTab();
                    KaplaoUiToast.ShowSuccess($"+{KaplaoEconomyService.FormatKc(res.rewardAmount)} за {platformKey}!");
                },
                onError: err =>
                {
                    isBusyAction = false;
                    SetStatus(err);
                    KaplaoUiToast.ShowError(err);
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
            le.minHeight = 82f;
            le.preferredHeight = 82f;
            le.flexibleWidth = 1f;

            KaplaoUiStyler.StyleCardRow(card, forceReplaceSprite: true);

            TextMeshProUGUI t = CreateChildText(card.transform, "Title", title, 16.5f, FontStyles.Bold,
                new Color(0xF8 / 255f, 0xFA / 255f, 0xFC / 255f, 1f),
                new Vector2(0f, 0.5f), new Vector2(1f, 1f), new Vector2(18f, 0f), new Vector2(-18f, -6f));
            t.alignment = TextAlignmentOptions.MidlineLeft;

            TextMeshProUGUI s = CreateChildText(card.transform, "Subtitle", subtitle, 13f, FontStyles.Normal,
                new Color(0x94 / 255f, 0xA3 / 255f, 0xB8 / 255f, 1f),
                new Vector2(0f, 0f), new Vector2(1f, 0.52f), new Vector2(18f, 6f), new Vector2(-18f, 0f));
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
            le.minHeight = 86f;
            le.preferredHeight = 86f;
            le.flexibleWidth = 1f;

            Image bg = card.GetComponent<Image>();
            bg.sprite = KaplaoUiSprites.RoundedRect(12);
            bg.type = Image.Type.Sliced;
            bg.pixelsPerUnitMultiplier = 14f / 12f;
            bg.color = new Color(0x17 / 255f, 0x20 / 255f, 0x36 / 255f, 0.96f);
            bg.raycastTarget = false;

            KaplaoUiStyler.EnsureChildBorder(card.transform, 12, 1, new Color(accentColor.r, accentColor.g, accentColor.b, 0.65f));

            // Left rarity stripe
            GameObject stripe = new GameObject("RarityStripe", typeof(RectTransform), typeof(Image));
            stripe.transform.SetParent(card.transform, false);
            Image sImg = stripe.GetComponent<Image>();
            sImg.sprite = KaplaoUiSprites.RoundedRect(4);
            sImg.type = Image.Type.Sliced;
            sImg.color = accentColor;
            sImg.raycastTarget = false;
            RectTransform sRt = stripe.GetComponent<RectTransform>();
            sRt.anchorMin = new Vector2(0f, 0.14f);
            sRt.anchorMax = new Vector2(0f, 0.86f);
            sRt.pivot = new Vector2(0f, 0.5f);
            sRt.anchoredPosition = new Vector2(6f, 0f);
            sRt.sizeDelta = new Vector2(5f, 0f);

            // Rarity Badge
            GameObject rBadge = new GameObject("RarityBadge", typeof(RectTransform), typeof(Image));
            rBadge.transform.SetParent(card.transform, false);
            Image rbImg = rBadge.GetComponent<Image>();
            rbImg.sprite = KaplaoUiSprites.Pill();
            rbImg.type = Image.Type.Sliced;
            rbImg.color = new Color(accentColor.r, accentColor.g, accentColor.b, 0.2f);
            rbImg.raycastTarget = false;
            RectTransform rbRt = rBadge.GetComponent<RectTransform>();
            rbRt.anchorMin = new Vector2(0f, 1f);
            rbRt.anchorMax = new Vector2(0f, 1f);
            rbRt.pivot = new Vector2(0f, 1f);
            rbRt.anchoredPosition = new Vector2(20f, -10f);
            rbRt.sizeDelta = new Vector2(96f, 20f);

            TextMeshProUGUI rbTmp = CreateChildText(rBadge.transform, "BadgeLabel", badgeText, 10.5f, FontStyles.Bold,
                accentColor, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            rbTmp.alignment = TextAlignmentOptions.Center;

            // Title
            TextMeshProUGUI titleTmp = CreateChildText(card.transform, "Title", title, 16.5f, FontStyles.Bold,
                new Color(0xF8 / 255f, 0xFA / 255f, 0xFC / 255f, 1f),
                new Vector2(0f, 0.5f), new Vector2(1f, 1f), new Vector2(124f, 4f), new Vector2(rightReserve, -8f));
            titleTmp.alignment = TextAlignmentOptions.MidlineLeft;
            titleTmp.textWrappingMode = TextWrappingModes.NoWrap;
            titleTmp.overflowMode = TextOverflowModes.Ellipsis;

            // Subtitle
            TextMeshProUGUI subTmp = CreateChildText(card.transform, "Subtitle", subtitle, 12.5f, FontStyles.Normal,
                new Color(0x94 / 255f, 0xA3 / 255f, 0xB8 / 255f, 1f),
                new Vector2(0f, 0f), new Vector2(1f, 0.5f), new Vector2(20f, 8f), new Vector2(rightReserve, 0f));
            subTmp.alignment = TextAlignmentOptions.MidlineLeft;
            subTmp.overflowMode = TextOverflowModes.Ellipsis;

            // Price / Status tag
            TextMeshProUGUI priceTmp = CreateChildText(card.transform, "PriceText", priceOrTagText, 14.5f, FontStyles.Bold,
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
                sbRt.sizeDelta = new Vector2(106f, 38f);

                TextMeshProUGUI secLbl = CreateChildText(secBtnObj.transform, "Text", secondaryButtonText, 13f, FontStyles.Bold,
                    Color.white, Vector2.zero, Vector2.one, new Vector2(6f, 0f), new Vector2(-6f, 0f));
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
            bRt.sizeDelta = new Vector2(hasSecondary ? 108f : 132f, 38f);

            TextMeshProUGUI btnLbl = CreateChildText(btnObj.transform, "Text", buttonText, 13.5f, FontStyles.Bold,
                Color.white, Vector2.zero, Vector2.one, new Vector2(6f, 0f), new Vector2(-6f, 0f));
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
                pendingBuyButtonText.text = "Купить";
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
                    lbl.text = $"Точно? ({listing.price} KC)";
                if (btn != null)
                    KaplaoUiStyler.StyleButton(btn, KaplaoButtonVariant.Success, forceReplaceSprite: true);
                return;
            }

            ClearPendingBuyConfirm();
            isBusyAction = true;
            SetStatus($"Покупка {listing.displayName}...");
            RebuildActiveTab();

            KaplaoEconomyService.BuyMarketListing(
                listing.id,
                onSuccess: res =>
                {
                    isBusyAction = false;
                    SetStatus(string.Empty);
                    long nextBal = res.buyerNewBalance ?? res.newBalance ?? KaplaoEconomyService.CachedBalance;
                    KaplaoUiToast.ShowSuccess($"Куплено на маркете: {listing.displayName}! ({KaplaoEconomyService.FormatKc(nextBal)})");
                    RefreshMarketListings();
                    RebuildActiveTab();
                },
                onError: err =>
                {
                    isBusyAction = false;
                    SetStatus(err);
                    KaplaoUiToast.ShowError(err);
                    RebuildActiveTab();
                });
        }

        void OnCancelMarketListingClicked(string listingId, string inventoryItemId, string displayName)
        {
            if (isBusyAction)
                return;

            isBusyAction = true;
            SetStatus($"Снятие лота {displayName}...");
            RebuildActiveTab();

            Action<KaplaoMarketActionResult> onSuccess = _ =>
            {
                isBusyAction = false;
                SetStatus(string.Empty);
                KaplaoUiToast.ShowSuccess($"Лот «{displayName}» снят с маркетплейса.");
                RefreshMarketListings();
                RebuildActiveTab();
            };
            Action<string> onError = err =>
            {
                isBusyAction = false;
                SetStatus(err);
                KaplaoUiToast.ShowError(err);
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
            sellOverlayTargetItem = item;

            KaplaoEconomyOverview overview = KaplaoEconomyService.CachedOverview;
            KaplaoMarketSettings mktSettings = cachedMarketResponse?.marketSettings ?? overview?.marketSettings ?? new KaplaoMarketSettings();
            int minPrice = Math.Max(1, mktSettings.minPrice);

            if (sellOverlayItemLabel != null)
                sellOverlayItemLabel.text = $"{item.displayName} ({item.rarity.ToUpperInvariant()})";

            long suggestedPrice = Math.Max(minPrice, 100);
            string statsLine = $"Мин. цена: {KaplaoEconomyService.FormatKc(minPrice)} • Комиссия: {mktSettings.feePercent}%";
            if (cachedMarketResponse?.priceStatsByItemId != null &&
                cachedMarketResponse.priceStatsByItemId.TryGetValue(item.itemId, out KaplaoMarketPriceStats stats) &&
                stats != null)
            {
                string floorStr = stats.floorPrice.HasValue ? KaplaoEconomyService.FormatKc(stats.floorPrice.Value) : "—";
                string avgStr = stats.avgSoldPrice.HasValue ? KaplaoEconomyService.FormatKc(stats.avgSoldPrice.Value) : "—";
                statsLine = $"Рынок — Мин: {floorStr} • Средняя: {avgStr}";
                if (stats.floorPrice.HasValue)
                    suggestedPrice = Math.Max(minPrice, stats.floorPrice.Value);
                else if (stats.avgSoldPrice.HasValue)
                    suggestedPrice = Math.Max(minPrice, stats.avgSoldPrice.Value);
            }

            if (sellOverlayStatsLabel != null)
                sellOverlayStatsLabel.text = statsLine;

            if (sellOverlayPriceInput != null)
                sellOverlayPriceInput.text = suggestedPrice.ToString();

            UpdateSellOverlayFeePreview();
            sellOverlayRoot.SetActive(true);
            sellOverlayRoot.transform.SetAsLastSibling();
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
            dim.color = new Color(0.02f, 0.04f, 0.08f, 0.82f);

            GameObject modal = new GameObject("SellDialog", typeof(RectTransform), typeof(Image));
            modal.transform.SetParent(sellOverlayRoot.transform, false);
            RectTransform mRt = modal.GetComponent<RectTransform>();
            mRt.anchorMin = new Vector2(0.5f, 0.5f);
            mRt.anchorMax = new Vector2(0.5f, 0.5f);
            mRt.pivot = new Vector2(0.5f, 0.5f);
            mRt.sizeDelta = new Vector2(460f, 300f);
            KaplaoUiStyler.StylePanel(modal, withShadow: true, withHeaderGlow: true, forceReplaceSprite: true);

            TextMeshProUGUI titleTmp = CreateChildText(modal.transform, "Title", "Выставить на маркетплейс", 20f, FontStyles.Bold,
                new Color(0xF8 / 255f, 0xFA / 255f, 0xFC / 255f, 1f),
                new Vector2(0f, 1f), new Vector2(1f, 1f), new Vector2(20f, -48f), new Vector2(-20f, -14f));
            titleTmp.alignment = TextAlignmentOptions.MidlineLeft;

            sellOverlayItemLabel = CreateChildText(modal.transform, "ItemLabel", string.Empty, 16f, FontStyles.Bold,
                new Color(0x38 / 255f, 0xBD / 255f, 0xF8 / 255f, 1f),
                new Vector2(0f, 1f), new Vector2(1f, 1f), new Vector2(20f, -84f), new Vector2(-20f, -52f));
            sellOverlayItemLabel.alignment = TextAlignmentOptions.MidlineLeft;

            sellOverlayStatsLabel = CreateChildText(modal.transform, "StatsLabel", string.Empty, 13f, FontStyles.Normal,
                new Color(0x94 / 255f, 0xA3 / 255f, 0xB8 / 255f, 1f),
                new Vector2(0f, 1f), new Vector2(1f, 1f), new Vector2(20f, -112f), new Vector2(-20f, -86f));
            sellOverlayStatsLabel.alignment = TextAlignmentOptions.MidlineLeft;

            // Price InputField
            GameObject inputObj = new GameObject("PriceInput", typeof(RectTransform), typeof(Image), typeof(TMP_InputField));
            inputObj.transform.SetParent(modal.transform, false);
            RectTransform inRt = inputObj.GetComponent<RectTransform>();
            inRt.anchorMin = new Vector2(0f, 1f);
            inRt.anchorMax = new Vector2(1f, 1f);
            inRt.pivot = new Vector2(0.5f, 1f);
            inRt.offsetMin = new Vector2(20f, -166f);
            inRt.offsetMax = new Vector2(-20f, -122f);

            GameObject textArea = new GameObject("Text Area", typeof(RectTransform), typeof(RectMask2D));
            textArea.transform.SetParent(inputObj.transform, false);
            RectTransform taRt = textArea.GetComponent<RectTransform>();
            taRt.anchorMin = Vector2.zero;
            taRt.anchorMax = Vector2.one;
            taRt.offsetMin = new Vector2(12f, 4f);
            taRt.offsetMax = new Vector2(-12f, -4f);

            TextMeshProUGUI placeholderTmp = CreateChildText(textArea.transform, "Placeholder", "Цена в KapCoins...", 15f, FontStyles.Italic,
                new Color(0x64 / 255f, 0x74 / 255f, 0x8B / 255f, 1f),
                Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            placeholderTmp.alignment = TextAlignmentOptions.MidlineLeft;

            TextMeshProUGUI inputTextTmp = CreateChildText(textArea.transform, "Text", string.Empty, 16f, FontStyles.Bold,
                Color.white, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            inputTextTmp.alignment = TextAlignmentOptions.MidlineLeft;
            if (uiFont != null)
            {
                placeholderTmp.font = uiFont;
                inputTextTmp.font = uiFont;
            }

            sellOverlayPriceInput = inputObj.GetComponent<TMP_InputField>();
            sellOverlayPriceInput.textViewport = taRt;
            sellOverlayPriceInput.textComponent = inputTextTmp;
            sellOverlayPriceInput.placeholder = placeholderTmp;
            sellOverlayPriceInput.contentType = TMP_InputField.ContentType.IntegerNumber;
            sellOverlayPriceInput.characterLimit = 8;
            KaplaoUiStyler.StyleInputField(sellOverlayPriceInput, forceReplaceSprite: true);
            sellOverlayPriceInput.onValueChanged.AddListener(_ => UpdateSellOverlayFeePreview());

            sellOverlayFeeLabel = CreateChildText(modal.transform, "FeePreview", string.Empty, 13.5f, FontStyles.Bold,
                new Color(0x34 / 255f, 0xD3 / 255f, 0x99 / 255f, 1f),
                new Vector2(0f, 1f), new Vector2(1f, 1f), new Vector2(20f, -212f), new Vector2(-20f, -176f));
            sellOverlayFeeLabel.alignment = TextAlignmentOptions.MidlineLeft;

            // Cancel & Confirm Buttons
            GameObject cancelObj = new GameObject("CancelSellButton", typeof(RectTransform), typeof(Image), typeof(Button));
            cancelObj.transform.SetParent(modal.transform, false);
            RectTransform cRt = cancelObj.GetComponent<RectTransform>();
            cRt.anchorMin = new Vector2(0f, 0f);
            cRt.anchorMax = new Vector2(0.48f, 0f);
            cRt.offsetMin = new Vector2(20f, 18f);
            cRt.offsetMax = new Vector2(-6f, 60f);
            TextMeshProUGUI cLbl = CreateChildText(cancelObj.transform, "Text", "Отмена", 14.5f, FontStyles.Bold,
                Color.white, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            cLbl.alignment = TextAlignmentOptions.Center;
            Button cancelBtn = cancelObj.GetComponent<Button>();
            KaplaoUiStyler.StyleButton(cancelBtn, KaplaoButtonVariant.Secondary, forceReplaceSprite: true);
            cancelBtn.onClick.AddListener(HideSellOverlay);

            GameObject okObj = new GameObject("ConfirmSellButton", typeof(RectTransform), typeof(Image), typeof(Button));
            okObj.transform.SetParent(modal.transform, false);
            RectTransform oRt = okObj.GetComponent<RectTransform>();
            oRt.anchorMin = new Vector2(0.52f, 0f);
            oRt.anchorMax = new Vector2(1f, 0f);
            oRt.offsetMin = new Vector2(6f, 18f);
            oRt.offsetMax = new Vector2(-20f, 60f);
            TextMeshProUGUI oLbl = CreateChildText(okObj.transform, "Text", "Выставить", 14.5f, FontStyles.Bold,
                Color.white, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            oLbl.alignment = TextAlignmentOptions.Center;
            sellOverlayConfirmButton = okObj.GetComponent<Button>();
            KaplaoUiStyler.StyleButton(sellOverlayConfirmButton, KaplaoButtonVariant.Success, forceReplaceSprite: true);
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
                sellOverlayFeeLabel.color = new Color(0xF5 / 255f, 0x9E / 255f, 0x0B / 255f, 1f);
                sellOverlayFeeLabel.text = $"Укажите цену от {minPrice} до 10 000 000 KC";
                if (sellOverlayConfirmButton != null)
                    sellOverlayConfirmButton.interactable = false;
                return;
            }

            long feeAmount = (price * feePercent) / 100L;
            long payout = price - feeAmount;
            sellOverlayFeeLabel.color = new Color(0x34 / 255f, 0xD3 / 255f, 0x99 / 255f, 1f);
            sellOverlayFeeLabel.text = $"Комиссия {feePercent}% (-{feeAmount} KC) → Вы получите: {KaplaoEconomyService.FormatKc(payout)}";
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
                KaplaoUiToast.ShowWarning($"Укажите цену от {minPrice} KC.");
                return;
            }

            KaplaoInventoryItem target = sellOverlayTargetItem;
            isBusyAction = true;
            SetStatus($"Выставление {target.displayName}...");
            HideSellOverlay();
            RebuildActiveTab();

            KaplaoEconomyService.CreateMarketListing(
                target.id,
                price,
                onSuccess: res =>
                {
                    isBusyAction = false;
                    SetStatus(string.Empty);
                    KaplaoUiToast.ShowSuccess(
                        res.unequippedPreset
                            ? $"Лот «{target.displayName}» выставлен ({KaplaoEconomyService.FormatKc(price)}). Активный пресет снят."
                            : $"Лот «{target.displayName}» выставлен за {KaplaoEconomyService.FormatKc(price)}!");
                    RefreshMarketListings();
                    RebuildActiveTab();
                },
                onError: err =>
                {
                    isBusyAction = false;
                    SetStatus(err);
                    KaplaoUiToast.ShowError(err);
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

        static Color GetRarityColor(string rarity)
        {
            switch ((rarity ?? string.Empty).Trim().ToLowerInvariant())
            {
                case "rare":
                    return new Color(0x38 / 255f, 0xBD / 255f, 0xF8 / 255f, 1f); // #38BDF8
                case "epic":
                    return new Color(0xA8 / 255f, 0x55 / 255f, 0xF7 / 255f, 1f); // #A855F7
                case "legendary":
                    return new Color(0xF5 / 255f, 0x9E / 255f, 0x0B / 255f, 1f); // #F59E0B
                case "mythic":
                    return new Color(0xEF / 255f, 0x44 / 255f, 0x44 / 255f, 1f); // #EF4444
                default:
                    return new Color(0x94 / 255f, 0xA3 / 255f, 0xB8 / 255f, 1f); // #94A3B8
            }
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
                        clonedLbl.text = "Маркетплейс";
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
