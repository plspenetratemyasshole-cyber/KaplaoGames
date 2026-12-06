using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.Text;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Networking;

namespace KaplaoGames.Shared
{
    [Serializable]
    public sealed class KaplaoShopCatalogItem
    {
        public string id = string.Empty;
        public string itemType = string.Empty; // "skin" | "nickname_preset"
        public string targetKey = string.Empty;
        public string displayName = string.Empty;
        public string description = string.Empty;
        public string rarity = "common";
        public long? shopPrice;
        public bool isAvailableInShop;
        public bool isTradeable;
        public int sortOrder;
        public int ownedCount;
    }

    [Serializable]
    public sealed class KaplaoInventoryItem
    {
        public string id = string.Empty;
        public string itemId = string.Empty;
        public string itemType = string.Empty;
        public string targetKey = string.Empty;
        public string displayName = string.Empty;
        public string description = string.Empty;
        public string rarity = "common";
        public string status = "owned";
        public bool isTradeable;
        public string acquiredVia = "shop";
        public string acquiredAt = string.Empty;
    }

    [Serializable]
    public sealed class KaplaoDailyStatus
    {
        public bool canClaim;
        public string nextClaimAt = string.Empty;
        public int streak;
        public long nextRewardAmount;
        public int baseReward;
        public int streakBonus;
    }

    [Serializable]
    public sealed class KaplaoSocialQuest
    {
        public string platform = string.Empty;
        public string url = string.Empty;
        public long reward;
        public bool claimed;
    }

    [Serializable]
    public sealed class KaplaoSocialQuestsSet
    {
        public KaplaoSocialQuest discord = new KaplaoSocialQuest { platform = "discord" };
        public KaplaoSocialQuest telegram = new KaplaoSocialQuest { platform = "telegram" };
        public KaplaoSocialQuest youtube = new KaplaoSocialQuest { platform = "youtube" };
    }

    [Serializable]
    public sealed class KaplaoMarketSettings
    {
        public int feePercent = 5;
        public int minPrice = 10;
        public int maxListingsPerPlayer = 20;
    }

    [Serializable]
    public sealed class KaplaoEconomyOverview
    {
        public bool ok;
        public string email = string.Empty;
        public string nickname = string.Empty;
        public bool isAdmin;
        public long balance;
        public long totalEarned;
        public long totalSpent;
        public string equippedNicknamePreset = "none";
        public string[] ownedSkinIds = Array.Empty<string>();
        public string[] ownedNicknamePresets = Array.Empty<string>();
        public KaplaoShopCatalogItem[] catalog = Array.Empty<KaplaoShopCatalogItem>();
        public KaplaoInventoryItem[] inventory = Array.Empty<KaplaoInventoryItem>();
        public KaplaoDailyStatus daily = new KaplaoDailyStatus();
        public KaplaoSocialQuestsSet socialQuests = new KaplaoSocialQuestsSet();
        public KaplaoMarketSettings marketSettings = new KaplaoMarketSettings();
    }

    [Serializable]
    public sealed class KaplaoMarketListing
    {
        public string id = string.Empty;
        public string inventoryItemId = string.Empty;
        public string itemId = string.Empty;
        public string displayName = string.Empty;
        public string description = string.Empty;
        public string itemType = string.Empty;
        public string targetKey = string.Empty;
        public string rarity = "common";
        public string sellerNickname = string.Empty;
        public bool isMine;
        public long price;
        public int feePercent;
        public long feeAmount;
        public long sellerPayout;
        public string status = "active";
        public string createdAt = string.Empty;
    }

    [Serializable]
    public sealed class KaplaoMarketPriceStats
    {
        public long? floorPrice;
        public long? lastSoldPrice;
        public long? avgSoldPrice;
        public int soldCount;
    }

    [Serializable]
    public sealed class KaplaoMarketListingsResponse
    {
        public bool ok;
        public KaplaoMarketListing[] listings = Array.Empty<KaplaoMarketListing>();
        public Dictionary<string, KaplaoMarketPriceStats> priceStatsByItemId = new Dictionary<string, KaplaoMarketPriceStats>(StringComparer.OrdinalIgnoreCase);
        public KaplaoMarketSettings marketSettings = new KaplaoMarketSettings();
        public string error = string.Empty;
    }

    [Serializable]
    public sealed class KaplaoMarketActionResult
    {
        public bool ok;
        public string listingId = string.Empty;
        public long? newBalance;
        public long? buyerNewBalance;
        public bool unequippedPreset;
        public string equippedNicknamePreset = string.Empty;
        public string error = string.Empty;
    }

    [Serializable]
    public sealed class KaplaoBuyResult
    {
        public bool ok;
        public long newBalance;
        public string inventoryId = string.Empty;
        public string error = string.Empty;
    }

    [Serializable]
    public sealed class KaplaoEquipResult
    {
        public bool ok;
        public string nicknamePreset = "none";
        public string error = string.Empty;
    }

    [Serializable]
    public sealed class KaplaoDailyClaimResult
    {
        public bool ok;
        public long rewardAmount;
        public long newBalance;
        public int streak;
        public string nextClaimAt = string.Empty;
        public string error = string.Empty;
    }

    [Serializable]
    public sealed class KaplaoSocialClaimResult
    {
        public bool ok;
        public string platform = string.Empty;
        public long rewardAmount;
        public long newBalance;
        public string error = string.Empty;
    }

    /// <summary>
    /// Client-side KapCoins economy service with PlayerPrefs caching and async HTTP API calls.
    /// </summary>
    public static class KaplaoEconomyService
    {
        const string BalancePrefsKey = "kaplao.economy.balance";
        const string OverviewJsonPrefsKey = "kaplao.economy.overviewJson";

        static bool cacheLoaded;
        static long cachedBalance;
        static KaplaoEconomyOverview cachedOverview;
        static KaplaoMarketListingsResponse cachedMarketListings;
        static KaplaoEconomyCoroutineHost hostRunner;

        public static event Action EconomyUpdated;

        public static KaplaoMarketListingsResponse CachedMarketListings => cachedMarketListings;

        public static long CachedBalance
        {
            get
            {
                EnsureCacheLoaded();
                return cachedBalance;
            }
        }

        public static KaplaoEconomyOverview CachedOverview
        {
            get
            {
                EnsureCacheLoaded();
                return cachedOverview;
            }
        }

        static void EnsureCacheLoaded()
        {
            if (cacheLoaded)
                return;

            cacheLoaded = true;
            string rawBal = PlayerPrefs.GetString(BalancePrefsKey, "0");
            if (!long.TryParse(rawBal, NumberStyles.Integer, CultureInfo.InvariantCulture, out cachedBalance) || cachedBalance < 0)
                cachedBalance = 0;

            string rawJson = PlayerPrefs.GetString(OverviewJsonPrefsKey, string.Empty);
            if (!string.IsNullOrWhiteSpace(rawJson))
            {
                try
                {
                    cachedOverview = JsonConvert.DeserializeObject<KaplaoEconomyOverview>(rawJson);
                }
                catch
                {
                    cachedOverview = null;
                }
            }
        }

        public static void SetCachedBalance(long balance)
        {
            EnsureCacheLoaded();
            long clamped = Math.Max(0L, balance);
            cachedBalance = clamped;
            if (cachedOverview != null)
                cachedOverview.balance = clamped;

            PlayerPrefs.SetString(BalancePrefsKey, clamped.ToString(CultureInfo.InvariantCulture));
            if (cachedOverview != null)
            {
                try
                {
                    PlayerPrefs.SetString(OverviewJsonPrefsKey, JsonConvert.SerializeObject(cachedOverview));
                }
                catch
                {
                    // Ignore cache serialize failure
                }
            }
            PlayerPrefs.Save();
            EconomyUpdated?.Invoke();
        }

        public static void ClearCache()
        {
            cacheLoaded = true;
            cachedBalance = 0;
            cachedOverview = null;
            PlayerPrefs.DeleteKey(BalancePrefsKey);
            PlayerPrefs.DeleteKey(OverviewJsonPrefsKey);
            PlayerPrefs.Save();
            EconomyUpdated?.Invoke();
        }

        public static string FormatKc(long amount)
        {
            var nfi = (NumberFormatInfo)CultureInfo.InvariantCulture.NumberFormat.Clone();
            nfi.NumberGroupSeparator = " ";
            nfi.NumberDecimalDigits = 0;
            return amount.ToString("N0", nfi) + " KC";
        }

        public static string ResolveWebsiteUrl()
        {
            PublicLevelCatalogConfig catalog = PublicLevelCatalogConfig.Load();
            if (catalog != null && !string.IsNullOrWhiteSpace(catalog.WebsiteUrl) &&
                !catalog.WebsiteUrl.Contains("localhost"))
            {
                return PublicLevelCatalogConfig.NormalizeWebsiteUrl(catalog.WebsiteUrl);
            }

            if (KaplaoAccountConfig.Instance != null)
            {
                string cfgUrl = KaplaoAccountConfig.Instance.WebsiteUrl;
                if (!string.IsNullOrWhiteSpace(cfgUrl) && !cfgUrl.Contains("localhost"))
                    return PublicLevelCatalogConfig.NormalizeWebsiteUrl(cfgUrl);
            }

            if (catalog != null && !string.IsNullOrWhiteSpace(catalog.WebsiteUrl))
                return PublicLevelCatalogConfig.NormalizeWebsiteUrl(catalog.WebsiteUrl);

            if (KaplaoAccountConfig.Instance != null && !string.IsNullOrWhiteSpace(KaplaoAccountConfig.Instance.WebsiteUrl))
                return PublicLevelCatalogConfig.NormalizeWebsiteUrl(KaplaoAccountConfig.Instance.WebsiteUrl);

            return PublicLevelCatalogConfig.CanonicalWebsiteUrl;
        }

        static MonoBehaviour EnsureHost()
        {
            if (hostRunner != null)
                return hostRunner;

            var go = new GameObject("KaplaoEconomyCoroutineHost");
            UnityEngine.Object.DontDestroyOnLoad(go);
            hostRunner = go.AddComponent<KaplaoEconomyCoroutineHost>();
            return hostRunner;
        }

        public static void FetchOverview(Action<KaplaoEconomyOverview> onSuccess = null, Action<string> onError = null)
        {
            EnsureHost().StartCoroutine(FetchOverviewCoroutine(onSuccess, onError));
        }

        public static void BuyItem(string itemId, Action<KaplaoBuyResult> onSuccess = null, Action<string> onError = null)
        {
            EnsureHost().StartCoroutine(BuyItemCoroutine(itemId, onSuccess, onError));
        }

        public static void EquipPreset(string presetName, Action<KaplaoEquipResult> onSuccess = null, Action<string> onError = null)
        {
            EnsureHost().StartCoroutine(EquipPresetCoroutine(presetName, onSuccess, onError));
        }

        public static void ClaimDaily(Action<KaplaoDailyClaimResult> onSuccess = null, Action<string> onError = null)
        {
            EnsureHost().StartCoroutine(ClaimDailyCoroutine(onSuccess, onError));
        }

        public static void ClaimSocial(string platform, Action<KaplaoSocialClaimResult> onSuccess = null, Action<string> onError = null)
        {
            EnsureHost().StartCoroutine(ClaimSocialCoroutine(platform, onSuccess, onError));
        }

        public static void FetchMarketListings(
            string search,
            string itemType,
            string rarity,
            string sort,
            Action<KaplaoMarketListingsResponse> onSuccess = null,
            Action<string> onError = null)
        {
            EnsureHost().StartCoroutine(FetchMarketListingsCoroutine(search, itemType, rarity, sort, onSuccess, onError));
        }

        public static void CreateMarketListing(
            string inventoryItemId,
            long price,
            Action<KaplaoMarketActionResult> onSuccess = null,
            Action<string> onError = null)
        {
            EnsureHost().StartCoroutine(CreateMarketListingCoroutine(inventoryItemId, price, onSuccess, onError));
        }

        public static void CancelMarketListing(
            string listingId,
            Action<KaplaoMarketActionResult> onSuccess = null,
            Action<string> onError = null)
        {
            EnsureHost().StartCoroutine(CancelMarketListingCoroutine(listingId, null, onSuccess, onError));
        }

        public static void CancelMarketListingByInventoryItem(
            string inventoryItemId,
            Action<KaplaoMarketActionResult> onSuccess = null,
            Action<string> onError = null)
        {
            EnsureHost().StartCoroutine(CancelMarketListingCoroutine(null, inventoryItemId, onSuccess, onError));
        }

        public static void BuyMarketListing(
            string listingId,
            Action<KaplaoMarketActionResult> onSuccess = null,
            Action<string> onError = null)
        {
            EnsureHost().StartCoroutine(BuyMarketListingCoroutine(listingId, onSuccess, onError));
        }

        public static IEnumerator FetchOverviewCoroutine(Action<KaplaoEconomyOverview> onSuccess, Action<string> onError)
        {
            if (!PlayerSession.IsLoggedIn || string.IsNullOrWhiteSpace(PlayerSession.AuthToken))
            {
                onError?.Invoke("Not signed in.");
                yield break;
            }

            if (Application.internetReachability == NetworkReachability.NotReachable)
            {
                onError?.Invoke("No internet connection.");
                yield break;
            }

            string requestToken = PlayerSession.AuthToken.Trim();
            string url = ResolveWebsiteUrl() + "/api/economy/me";
            using (UnityWebRequest req = UnityWebRequest.Get(url))
            {
                req.SetRequestHeader("Authorization", "Bearer " + requestToken);
                req.SetRequestHeader("X-Kaplao-Auth-Token", requestToken);
                req.timeout = 12;
                yield return req.SendWebRequest();

                if (!PlayerSession.IsLoggedIn ||
                    !string.Equals(PlayerSession.AuthToken?.Trim(), requestToken, StringComparison.Ordinal))
                {
                    onError?.Invoke("Session changed.");
                    yield break;
                }

                string body = req.downloadHandler != null ? req.downloadHandler.text : string.Empty;
                if (req.result != UnityWebRequest.Result.Success)
                {
                    onError?.Invoke(ExtractError(body, req.error, req.responseCode));
                    yield break;
                }

                try
                {
                    KaplaoEconomyOverview overview = JsonConvert.DeserializeObject<KaplaoEconomyOverview>(body);
                    if (overview == null || !overview.ok)
                    {
                        onError?.Invoke(ExtractError(body, "Invalid economy payload.", req.responseCode));
                        yield break;
                    }

                    ApplyOverviewToCache(overview);
                    onSuccess?.Invoke(overview);
                }
                catch (Exception ex)
                {
                    onError?.Invoke(ex.Message);
                }
            }
        }

        public static IEnumerator BuyItemCoroutine(string itemId, Action<KaplaoBuyResult> onSuccess, Action<string> onError)
        {
            if (!PlayerSession.IsLoggedIn || string.IsNullOrWhiteSpace(PlayerSession.AuthToken))
            {
                onError?.Invoke("Not signed in.");
                yield break;
            }

            string url = ResolveWebsiteUrl() + "/api/economy/shop/buy";
            string json = new JObject
            {
                ["itemId"] = itemId ?? string.Empty
            }.ToString(Formatting.None);
            yield return PostAuthorizedJson(url, json, body =>
            {
                KaplaoBuyResult res = JsonConvert.DeserializeObject<KaplaoBuyResult>(body);
                if (res != null && res.ok)
                {
                    SetCachedBalance(res.newBalance);
                    onSuccess?.Invoke(res);
                    FetchOverview();
                }
                else
                {
                    onError?.Invoke(res != null && !string.IsNullOrWhiteSpace(res.error) ? res.error : "Purchase failed.");
                }
            }, onError);
        }

        public static IEnumerator EquipPresetCoroutine(string presetName, Action<KaplaoEquipResult> onSuccess, Action<string> onError)
        {
            if (!PlayerSession.IsLoggedIn || string.IsNullOrWhiteSpace(PlayerSession.AuthToken))
            {
                onError?.Invoke("Not signed in.");
                yield break;
            }

            string url = ResolveWebsiteUrl() + "/api/economy/equip";
            string json = new JObject
            {
                ["presetName"] = string.IsNullOrWhiteSpace(presetName) ? "none" : presetName.Trim()
            }.ToString(Formatting.None);
            yield return PostAuthorizedJson(url, json, body =>
            {
                KaplaoEquipResult res = JsonConvert.DeserializeObject<KaplaoEquipResult>(body);
                if (res != null && res.ok)
                {
                    string nextPreset = string.IsNullOrWhiteSpace(res.nicknamePreset) ? "none" : res.nicknamePreset;
                    PlayerSession.SetCachedNicknamePreset(nextPreset);
                    if (cachedOverview != null)
                    {
                        cachedOverview.equippedNicknamePreset = nextPreset;
                        SaveCachedOverviewOnly();
                    }
                    if (!KaplaoNicknamePresetCatalog.IsNonePreset(nextPreset) &&
                        !KaplaoNicknamePresetCatalog.TryGetStyle(nextPreset, out _))
                    {
                        KaplaoNicknamePresetCatalog.RequestRefresh(force: true);
                    }
                    else
                    {
                        KaplaoNicknamePresetCatalog.RequestRefresh();
                    }
                    EconomyUpdated?.Invoke();
                    onSuccess?.Invoke(res);
                }
                else
                {
                    onError?.Invoke(res != null && !string.IsNullOrWhiteSpace(res.error) ? res.error : "Equip failed.");
                }
            }, onError);
        }

        public static IEnumerator ClaimDailyCoroutine(Action<KaplaoDailyClaimResult> onSuccess, Action<string> onError)
        {
            if (!PlayerSession.IsLoggedIn || string.IsNullOrWhiteSpace(PlayerSession.AuthToken))
            {
                onError?.Invoke("Not signed in.");
                yield break;
            }

            string url = ResolveWebsiteUrl() + "/api/economy/rewards/daily";
            yield return PostAuthorizedJson(url, "{}", body =>
            {
                KaplaoDailyClaimResult res = JsonConvert.DeserializeObject<KaplaoDailyClaimResult>(body);
                if (res != null && res.ok)
                {
                    if (cachedOverview != null && cachedOverview.daily != null)
                    {
                        cachedOverview.daily.canClaim = false;
                        cachedOverview.daily.streak = res.streak;
                        if (!string.IsNullOrWhiteSpace(res.nextClaimAt))
                            cachedOverview.daily.nextClaimAt = res.nextClaimAt;
                    }
                    SetCachedBalance(res.newBalance);
                    onSuccess?.Invoke(res);
                    FetchOverview();
                }
                else
                {
                    onError?.Invoke(res != null && !string.IsNullOrWhiteSpace(res.error) ? res.error : "Daily reward unavailable.");
                }
            }, onError);
        }

        public static IEnumerator ClaimSocialCoroutine(string platform, Action<KaplaoSocialClaimResult> onSuccess, Action<string> onError)
        {
            if (!PlayerSession.IsLoggedIn || string.IsNullOrWhiteSpace(PlayerSession.AuthToken))
            {
                onError?.Invoke("Not signed in.");
                yield break;
            }

            string url = ResolveWebsiteUrl() + "/api/economy/rewards/social";
            string json = new JObject
            {
                ["platform"] = (platform ?? string.Empty).Trim().ToLowerInvariant()
            }.ToString(Formatting.None);
            yield return PostAuthorizedJson(url, json, body =>
            {
                KaplaoSocialClaimResult res = JsonConvert.DeserializeObject<KaplaoSocialClaimResult>(body);
                if (res != null && res.ok)
                {
                    if (cachedOverview != null && cachedOverview.socialQuests != null)
                    {
                        string p = (platform ?? string.Empty).Trim().ToLowerInvariant();
                        if (p == "discord" && cachedOverview.socialQuests.discord != null)
                            cachedOverview.socialQuests.discord.claimed = true;
                        else if (p == "telegram" && cachedOverview.socialQuests.telegram != null)
                            cachedOverview.socialQuests.telegram.claimed = true;
                        else if (p == "youtube" && cachedOverview.socialQuests.youtube != null)
                            cachedOverview.socialQuests.youtube.claimed = true;
                    }
                    SetCachedBalance(res.newBalance);
                    onSuccess?.Invoke(res);
                    FetchOverview();
                }
                else
                {
                    onError?.Invoke(res != null && !string.IsNullOrWhiteSpace(res.error) ? res.error : "Social reward unavailable.");
                }
            }, onError);
        }

        public static IEnumerator FetchMarketListingsCoroutine(
            string search,
            string itemType,
            string rarity,
            string sort,
            Action<KaplaoMarketListingsResponse> onSuccess,
            Action<string> onError)
        {
            if (Application.internetReachability == NetworkReachability.NotReachable)
            {
                onError?.Invoke("No internet connection.");
                yield break;
            }

            var qs = new List<string>(4);
            if (!string.IsNullOrWhiteSpace(search))
                qs.Add("search=" + UnityWebRequest.EscapeURL(search.Trim()));
            if (!string.IsNullOrWhiteSpace(itemType) && !string.Equals(itemType, "all", StringComparison.OrdinalIgnoreCase))
                qs.Add("itemType=" + UnityWebRequest.EscapeURL(itemType.Trim().ToLowerInvariant()));
            if (!string.IsNullOrWhiteSpace(rarity) && !string.Equals(rarity, "all", StringComparison.OrdinalIgnoreCase))
                qs.Add("rarity=" + UnityWebRequest.EscapeURL(rarity.Trim().ToLowerInvariant()));
            if (!string.IsNullOrWhiteSpace(sort))
                qs.Add("sort=" + UnityWebRequest.EscapeURL(sort.Trim().ToLowerInvariant()));

            string url = ResolveWebsiteUrl() + "/api/market/listings" + (qs.Count > 0 ? "?" + string.Join("&", qs) : string.Empty);
            using (UnityWebRequest req = UnityWebRequest.Get(url))
            {
                if (PlayerSession.IsLoggedIn && !string.IsNullOrWhiteSpace(PlayerSession.AuthToken))
                {
                    string requestToken = PlayerSession.AuthToken.Trim();
                    req.SetRequestHeader("Authorization", "Bearer " + requestToken);
                    req.SetRequestHeader("X-Kaplao-Auth-Token", requestToken);
                }
                req.timeout = 12;
                yield return req.SendWebRequest();

                string body = req.downloadHandler != null ? req.downloadHandler.text : string.Empty;
                if (req.result != UnityWebRequest.Result.Success)
                {
                    onError?.Invoke(ExtractError(body, req.error, req.responseCode));
                    yield break;
                }

                try
                {
                    KaplaoMarketListingsResponse parsed = JsonConvert.DeserializeObject<KaplaoMarketListingsResponse>(body);
                    if (parsed == null || !parsed.ok)
                    {
                        onError?.Invoke(ExtractError(body, "Invalid marketplace payload.", req.responseCode));
                        yield break;
                    }

                    if (parsed.listings == null)
                        parsed.listings = Array.Empty<KaplaoMarketListing>();
                    if (parsed.priceStatsByItemId == null)
                        parsed.priceStatsByItemId = new Dictionary<string, KaplaoMarketPriceStats>(StringComparer.OrdinalIgnoreCase);
                    if (parsed.marketSettings == null)
                        parsed.marketSettings = new KaplaoMarketSettings();

                    cachedMarketListings = parsed;
                    onSuccess?.Invoke(parsed);
                }
                catch (Exception ex)
                {
                    onError?.Invoke(ex.Message);
                }
            }
        }

        public static IEnumerator CreateMarketListingCoroutine(
            string inventoryItemId,
            long price,
            Action<KaplaoMarketActionResult> onSuccess,
            Action<string> onError)
        {
            if (!PlayerSession.IsLoggedIn || string.IsNullOrWhiteSpace(PlayerSession.AuthToken))
            {
                onError?.Invoke("Not signed in.");
                yield break;
            }

            string url = ResolveWebsiteUrl() + "/api/market/list";
            string json = new JObject
            {
                ["inventoryItemId"] = inventoryItemId ?? string.Empty,
                ["price"] = price
            }.ToString(Formatting.None);

            yield return PostAuthorizedJson(url, json, body =>
            {
                KaplaoMarketActionResult res = JsonConvert.DeserializeObject<KaplaoMarketActionResult>(body);
                if (res != null && res.ok)
                {
                    if (!string.IsNullOrWhiteSpace(res.equippedNicknamePreset))
                        PlayerSession.SetCachedNicknamePreset(res.equippedNicknamePreset);
                    else if (res.unequippedPreset)
                        PlayerSession.SetCachedNicknamePreset("none");

                    onSuccess?.Invoke(res);
                    FetchOverview();
                }
                else
                {
                    onError?.Invoke(res != null && !string.IsNullOrWhiteSpace(res.error) ? res.error : "Listing failed.");
                }
            }, onError);
        }

        public static IEnumerator CancelMarketListingCoroutine(
            string listingId,
            string inventoryItemId,
            Action<KaplaoMarketActionResult> onSuccess,
            Action<string> onError)
        {
            if (!PlayerSession.IsLoggedIn || string.IsNullOrWhiteSpace(PlayerSession.AuthToken))
            {
                onError?.Invoke("Not signed in.");
                yield break;
            }

            string url = ResolveWebsiteUrl() + "/api/market/cancel";
            var payload = new JObject();
            if (!string.IsNullOrWhiteSpace(listingId))
                payload["listingId"] = listingId.Trim();
            if (!string.IsNullOrWhiteSpace(inventoryItemId))
                payload["inventoryItemId"] = inventoryItemId.Trim();

            yield return PostAuthorizedJson(url, payload.ToString(Formatting.None), body =>
            {
                KaplaoMarketActionResult res = JsonConvert.DeserializeObject<KaplaoMarketActionResult>(body);
                if (res != null && res.ok)
                {
                    onSuccess?.Invoke(res);
                    FetchOverview();
                }
                else
                {
                    onError?.Invoke(res != null && !string.IsNullOrWhiteSpace(res.error) ? res.error : "Cancel failed.");
                }
            }, onError);
        }

        public static IEnumerator BuyMarketListingCoroutine(
            string listingId,
            Action<KaplaoMarketActionResult> onSuccess,
            Action<string> onError)
        {
            if (!PlayerSession.IsLoggedIn || string.IsNullOrWhiteSpace(PlayerSession.AuthToken))
            {
                onError?.Invoke("Not signed in.");
                yield break;
            }

            string url = ResolveWebsiteUrl() + "/api/market/buy";
            string json = new JObject
            {
                ["listingId"] = listingId ?? string.Empty
            }.ToString(Formatting.None);

            yield return PostAuthorizedJson(url, json, body =>
            {
                KaplaoMarketActionResult res = JsonConvert.DeserializeObject<KaplaoMarketActionResult>(body);
                if (res != null && res.ok)
                {
                    long nextBal = res.buyerNewBalance ?? res.newBalance ?? cachedBalance;
                    SetCachedBalance(nextBal);
                    onSuccess?.Invoke(res);
                    FetchOverview();
                }
                else
                {
                    onError?.Invoke(res != null && !string.IsNullOrWhiteSpace(res.error) ? res.error : "Market purchase failed.");
                }
            }, onError);
        }

        static IEnumerator PostAuthorizedJson(string url, string json, Action<string> onRawSuccess, Action<string> onError)
        {
            if (Application.internetReachability == NetworkReachability.NotReachable)
            {
                onError?.Invoke("No internet connection.");
                yield break;
            }

            string requestToken = PlayerSession.AuthToken?.Trim() ?? string.Empty;
            if (!PlayerSession.IsLoggedIn || string.IsNullOrEmpty(requestToken))
            {
                onError?.Invoke("Not signed in.");
                yield break;
            }

            byte[] bytes = Encoding.UTF8.GetBytes(json ?? "{}");
            using (UnityWebRequest req = new UnityWebRequest(url, UnityWebRequest.kHttpVerbPOST))
            {
                req.uploadHandler = new UploadHandlerRaw(bytes);
                req.downloadHandler = new DownloadHandlerBuffer();
                req.SetRequestHeader("Content-Type", "application/json");
                req.SetRequestHeader("Authorization", "Bearer " + requestToken);
                req.SetRequestHeader("X-Kaplao-Auth-Token", requestToken);
                req.timeout = 12;
                yield return req.SendWebRequest();

                if (!PlayerSession.IsLoggedIn ||
                    !string.Equals(PlayerSession.AuthToken?.Trim(), requestToken, StringComparison.Ordinal))
                {
                    onError?.Invoke("Session changed.");
                    yield break;
                }

                string body = req.downloadHandler != null ? req.downloadHandler.text : string.Empty;
                if (req.result != UnityWebRequest.Result.Success)
                {
                    Debug.LogWarning(
                        $"[KaplaoEconomyService] POST failed url={url} finalUrl={req.url} status={req.responseCode} error={req.error}");
                    onError?.Invoke(ExtractError(body, req.error, req.responseCode));
                    yield break;
                }

                try
                {
                    onRawSuccess?.Invoke(body);
                }
                catch (Exception ex)
                {
                    onError?.Invoke(ex.Message);
                }
            }
        }

        static void ApplyOverviewToCache(KaplaoEconomyOverview overview)
        {
            cacheLoaded = true;
            cachedOverview = overview;
            cachedBalance = Math.Max(0L, overview.balance);

            RunnerSkinPreference.SetOwnedAdminSkinIds(overview.ownedSkinIds ?? Array.Empty<string>());
            if (!string.IsNullOrWhiteSpace(overview.equippedNicknamePreset))
                PlayerSession.SetCachedNicknamePreset(overview.equippedNicknamePreset);

            PlayerPrefs.SetString(BalancePrefsKey, cachedBalance.ToString(CultureInfo.InvariantCulture));
            SaveCachedOverviewOnly();
            PlayerPrefs.Save();
            KaplaoNicknamePresetCatalog.RequestRefresh();
            EconomyUpdated?.Invoke();
        }

        static void SaveCachedOverviewOnly()
        {
            if (cachedOverview == null)
                return;

            try
            {
                PlayerPrefs.SetString(OverviewJsonPrefsKey, JsonConvert.SerializeObject(cachedOverview));
                PlayerPrefs.Save();
            }
            catch
            {
                // Ignore serialization failure
            }
        }

        static string ExtractError(string body, string fallbackError, long statusCode)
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

            if (!string.IsNullOrWhiteSpace(fallbackError))
                return $"{fallbackError} ({statusCode})";

            return $"Request failed ({statusCode})";
        }

        sealed class KaplaoEconomyCoroutineHost : MonoBehaviour
        {
            void OnDestroy()
            {
                if (hostRunner == this)
                    hostRunner = null;
            }
        }
    }
}
