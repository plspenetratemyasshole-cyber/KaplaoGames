#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using KaplaoGames.Shared;
using KaplaoGames.UI;
using TMPro;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace KaplaoGames.Editor
{
    /// <summary>
    /// Adds language dropdown to SettingsPanel and syncs localization entries without clobbering existing ones.
    /// </summary>
    public static class LanguageSettingsSetup
    {
        const string MainMenuScenePath = "Assets/Scenes/MainMenu.unity";
        const string LocalizationTablePath = "Assets/Resources/LocalizationTable.asset";
        const string PanelName = "SettingsPanel";

        [MenuItem("Kaplao/Setup Language Settings")]
        public static void SetupLanguageSettings()
        {
            Scene scene = EditorSceneManager.OpenScene(MainMenuScenePath, OpenSceneMode.Single);
            Canvas canvas = UnityEngine.Object.FindFirstObjectByType<Canvas>();
            if (canvas == null)
            {
                Debug.LogError("[Kaplao] Canvas not found in MainMenu.");
                return;
            }

            Transform panel = FindSettingsPanel(canvas.transform);
            if (panel == null)
            {
                Debug.LogError("[Kaplao] SettingsPanel not found. Run Kaplao/Setup Settings Panel first.");
                return;
            }

            EnsureLabel(panel, "LanguageLabel", "Language", new Vector2(-160f, -65f), 22f);
            TMP_Dropdown dropdown = EditorUiDropdownUtility.EnsureDropdown(
                panel, "LanguageDropdown", new Vector2(40f, -65f), new Vector2(220f, 36f),
                new[] { "English", "Russian" });

            MainMenuUI menuUi = canvas.GetComponent<MainMenuUI>() ??
                                UnityEngine.Object.FindFirstObjectByType<MainMenuUI>();
            if (menuUi != null)
            {
                SerializedObject serialized = new SerializedObject(menuUi);
                serialized.FindProperty("settingsLanguageDropdown").objectReferenceValue = dropdown;
                serialized.ApplyModifiedPropertiesWithoutUndo();
                EditorUtility.SetDirty(menuUi);
            }

            EditorSceneManager.MarkSceneDirty(scene);
            EditorSceneManager.SaveScene(scene);
            Debug.Log("[Kaplao] Language settings setup complete.");
        }

        static Transform FindSettingsPanel(Transform canvas)
        {
            Transform mainPanel = canvas.Find("MainPanel");
            if (mainPanel != null && mainPanel.parent != null)
            {
                Transform panel = mainPanel.parent.Find(PanelName);
                if (panel != null) return panel;
            }

            for (int i = 0; i < canvas.childCount; i++)
            {
                Transform child = canvas.GetChild(i);
                Transform panel = child.Find(PanelName);
                if (panel != null) return panel;
            }

            return canvas.Find(PanelName);
        }

        static void EnsureLabel(Transform parent, string name, string text, Vector2 pos, float fontSize)
        {
            Transform existing = parent.Find(name);
            GameObject labelObject = existing != null ? existing.gameObject : new GameObject(name, typeof(RectTransform));
            if (existing == null)
                labelObject.transform.SetParent(parent, false);

            RectTransform rect = labelObject.GetComponent<RectTransform>();
            rect.anchorMin = rect.anchorMax = rect.pivot = new Vector2(0.5f, 0.5f);
            rect.anchoredPosition = pos;
            rect.sizeDelta = new Vector2(280f, 40f);

            TextMeshProUGUI label = labelObject.GetComponent<TextMeshProUGUI>() ??
                                    labelObject.AddComponent<TextMeshProUGUI>();
            label.text = text;
            label.fontSize = fontSize;
            label.alignment = TextAlignmentOptions.Center;
            label.color = Color.white;
            label.raycastTarget = false;
        }

        [MenuItem("Kaplao/Localization/Sync Shop & Trade Keys")]
        public static void SyncShopTradeLocalizationKeys()
        {
            LocalizationTable table = AssetDatabase.LoadAssetAtPath<LocalizationTable>(LocalizationTablePath);
            if (table == null)
            {
                Debug.LogError($"[Kaplao] LocalizationTable not found at {LocalizationTablePath}");
                return;
            }

            var additions = new (string key, string en, string ru)[]
            {
                // Main Menu & Profile Badge
                ("Shop & Rewards", "Shop & Rewards", "Магазин и награды"),
                ("Signed in", "Signed in", "Вход выполнен"),
                ("Guest • Sign in", "Guest • Sign in", "Гость • Войти"),
                ("Guest", "Guest", "Гость"),

                // ShopPanel static labels
                ("KapCoins Shop", "KapCoins Shop", "Магазин KapCoins"),
                ("Close", "Close", "Закрыть"),
                ("Shop", "Shop", "Магазин"),
                ("Inventory", "Inventory", "Инвентарь"),
                ("Rewards", "Rewards", "Награды"),
                ("Marketplace", "Marketplace", "Маркетплейс"),
                ("Shop Guest Notice", "Sign in to your Kaplao account in Settings to use KapCoins and the Shop", "Войдите в аккаунт Kaplao в настройках, чтобы использовать KapCoins и Магазин"),
                ("Shop Sign In", "Sign in", "Войти"),

                // Parkour Duels
                ("Duels", "Duels", "Дуэли"),
                ("Parkour Duels", "Parkour Duels", "Паркур Дуэли"),
                ("Host Online", "Host Online", "Хост онлайн"),
                ("Host Offline", "Host Offline", "Хост оффлайн"),
                ("Find Duel", "Find Duel", "Найти дуэль"),
                ("Cancel Search", "Cancel Search", "Отменить поиск"),
                ("Searching for opponent...", "Searching for opponent...", "Поиск соперника..."),
                ("Opponent found! Starting server...", "Opponent found! Starting server...", "Соперник найден! Запуск сервера..."),
                ("Matches", "Matches", "Матчи"),
                ("Wins", "Wins", "Победы"),
                ("Losses", "Losses", "Поражения"),
                ("Winrate", "Winrate", "Винрейт"),
                ("Best Streak", "Best Streak", "Лучшая серия"),
                ("Recent Matches", "Recent Matches", "Недавние матчи"),
                ("No duel matches yet", "No duel matches yet", "Матчей пока нет"),
                ("Duel Guest Notice", "Sign in to play Parkour Duels and track your stats", "Войдите в аккаунт, чтобы играть в Паркур Дуэли и отслеживать статистику"),
                ("No active duel maps", "No active duel maps", "Нет активных карт для дуэлей"),
                ("Duel host is offline", "Duel host is offline", "Хост дуэлей оффлайн"),
                ("Waiting for opponent...", "Waiting for opponent...", "Ожидание соперника..."),
                ("Round {0}", "Round {0}", "Раунд {0}"),
                ("Your Pick", "Your Pick", "Ваш выбор"),
                ("Waiting for {0} to pick", "Waiting for {0} to pick", "Ожидание выбора {0}"),
                ("Rank {0}", "Rank {0}", "Ранг {0}"),
                ("Pick", "Pick", "Выбрать"),
                ("Played", "Played", "Сыграно"),
                ("Ready", "Ready", "Готов"),
                ("Loading...", "Loading...", "Загрузка..."),
                ("You", "You", "Вы"),
                ("Round Winner: {0}", "Round Winner: {0}", "Победитель раунда: {0}"),
                ("Victory", "Victory", "Победа"),
                ("Defeat", "Defeat", "Поражение"),
                ("Opponent forfeited", "Opponent forfeited", "Соперник сдался"),
                ("Return to Menu", "Return to Menu", "В меню"),
                ("Duel Finish", "Duel Finish", "Финиш дуэли"),

                // ShopPanel dynamic status & cards
                ("Loading shop data...", "Loading shop data...", "Загрузка данных магазина..."),
                ("Loading marketplace...", "Loading marketplace...", "Загрузка маркетплейса..."),
                ("Loading shop...", "Loading shop...", "Загрузка магазина..."),
                ("Connecting to Kaplao server for catalog and balance.", "Connecting to Kaplao server for catalog and balance.", "Подключаемся к серверу Kaplao для получения каталога и баланса."),
                ("Shop is empty", "Shop is empty", "Магазин пуст"),
                ("Admin has not added items to the official shop yet.", "Admin has not added items to the official shop yet.", "Администратор пока не добавил товары в официальный магазин."),
                ("Inventory is empty", "Inventory is empty", "Инвентарь пуст"),
                ("Buy skins or nickname presets in the Shop tab or claim rewards!", "Buy skins or nickname presets in the Shop tab or claim rewards!", "Купите скины или пресеты ников во вкладке «Магазин» или заберите награды!"),
                ("Fetching active player listings and market prices.", "Fetching active player listings and market prices.", "Получаем актуальные лоты игроков и рыночные цены."),
                ("No listings yet", "No listings yet", "Лотов пока нет"),
                ("You can list your item for sale in the Inventory tab!", "You can list your item for sale in the Inventory tab!", "Вы можете выставить свой предмет во вкладке «Инвентарь»!"),

                // Item types, rarities, badges
                ("Runner Skin", "Runner Skin", "Скин раннера"),
                ("Nickname Preset", "Nickname Preset", "Пресет ника"),
                ("Skin Short", "Skin", "Скин"),
                ("Preset Short", "Preset", "Пресет"),
                ("Rarity Common", "COMMON", "ОБЫЧНЫЙ"),
                ("Rarity Rare", "RARE", "РЕДКИЙ"),
                ("Rarity Epic", "EPIC", "ЭПИЧЕСКИЙ"),
                ("Rarity Legendary", "LEGENDARY", "ЛЕГЕНДАРНЫЙ"),
                ("Rarity Mythic", "MYTHIC", "МИФИЧЕСКИЙ"),
                ("In inventory (x{0})", "In inventory (x{0})", "В инвентаре (x{0})"),
                ("LISTED ON MARKET", "LISTED", "НА МАРКЕТЕ"),
                ("Inventory Status Owned", "OWNED", "В НАЛИЧИИ"),
                ("Inventory Active", "Active", "Активен"),
                ("Available in Settings -> Skins", "Available in Settings -> Skins", "Доступен в Settings -> Skins"),

                // Shop & Market buttons
                ("Buy", "Buy", "Купить"),
                ("Not enough KC", "Low KC", "Мало KC"),
                ("Delist", "Remove", "Снять"),
                ("Unequip", "Unequip", "Снять"),
                ("Equip", "Equip", "Надеть"),
                ("Sell", "Sell", "Продать"),
                ("Open Settings", "Settings", "В Settings"),
                ("Confirm Buy ({0} KC)", "Sure? ({0} KC)", "Точно? ({0} KC)"),

                // Market filter bar & card metadata
                ("Filter All", "All", "Все"),
                ("Filter Skins", "Skins", "Скины"),
                ("Filter Nicknames", "Nicknames", "Ники"),
                ("Sort: Newest", "Sort: Newest", "Сорт: Новые"),
                ("Sort: Cheapest", "Sort: Cheapest", "Сорт: Дешевле"),
                ("Player Fallback", "Player", "Игрок"),
                ("Market Avg {0}", "Avg: {0}", "Средняя: {0}"),
                ("Market Floor {0}", "Min: {0}", "Мин: {0}"),
                ("Market Seller", "Seller: {0}", "Продавец: {0}"),
                ("Market Seller You", " (You)", " (Вы)"),

                // Rewards tab & countdowns
                ("Daily Bonus Title", "Daily Bonus", "Ежедневный бонус"),
                ("Daily Day Badge", "DAY {0}/7", "ДЕНЬ {0}/7"),
                ("Daily Streak Ready", "Streak: Day {0}/7 • Reward ready: +{1}", "Стрик: День {0}/7 • Готово к получению: +{1}"),
                ("Daily Streak Timer", "Streak: Day {0}/7 • Next in {1}", "Стрик: День {0}/7 • Следующая через {1}"),
                ("Daily Streak Waiting", "Streak: Day {0}/7 • Waiting for next reward", "Стрик: День {0}/7 • Ожидание следующей награды"),
                ("Claim Amount {0}", "Claim +{0} KC", "Забрать +{0} KC"),
                ("Timer Placeholder", "Timer...", "Таймер..."),
                ("Discord Quest Title", "Discord — Kaplao Community", "Discord — Сообщество Kaplao"),
                ("Telegram Quest Title", "Telegram — News & Updates", "Telegram — Новости и обновления"),
                ("YouTube Quest Title", "YouTube — Kaplao Channel", "YouTube — Канал Kaplao"),
                ("Social Quest Subtitle", "Open the link and claim a one-time reward.", "Перейдите по ссылке и заберите одноразовую награду."),
                ("Claimed", "Claimed", "Получено"),
                ("Open Link", "Open", "Перейти"),
                ("Checking Seconds", "Wait {0}s...", "Проверка {0}с..."),

                // Sell Overlay
                ("Sell Modal Title", "List on Marketplace", "Выставить на маркетплейс"),
                ("Sell Price Placeholder", "Price in KapCoins...", "Цена в KapCoins..."),
                ("Sell Confirm Button", "List Item", "Выставить"),
                ("Action Cancel", "Cancel", "Отмена"),
                ("Sell Stats Min Fee", "Min price: {0} • Fee: {1}%", "Мин. цена: {0} • Комиссия: {1}%"),
                ("Sell Stats Market", "Market — Min: {0} • Avg: {1}", "Рынок — Мин: {0} • Средняя: {1}"),
                ("Sell Price Range", "Enter a price from {0} to 10,000,000 KC", "Укажите цену от {0} до 10 000 000 KC"),
                ("Sell Fee Preview", "Fee {0}% (-{1} KC) -> You receive: {2}", "Комиссия {0}% (-{1} KC) -> Вы получите: {2}"),
                ("Sell Min Warning", "Enter a price of at least {0} KC.", "Укажите цену от {0} KC."),

                // Shop Status & Toasts
                ("Buying Item Status", "Buying {0}...", "Покупка {0}..."),
                ("Bought Item Toast", "Bought: {0}! ({1})", "Куплено: {0}! ({1})"),
                ("Applying Preset Status", "Applying nickname preset...", "Применение пресета ника..."),
                ("Preset Unequipped Toast", "Nickname preset unequipped", "Пресет ника снят"),
                ("Preset Equipped Toast", "Preset \"{0}\" equipped!", "Пресет «{0}» надет!"),
                ("Claiming Daily Status", "Claiming daily reward...", "Получение ежедневной награды..."),
                ("Claimed Daily Toast", "Claimed +{0} (Day {1}/7)!", "Получено +{0} (День {1}/7)!"),
                ("Checking Reward Status", "Checking {0} reward...", "Проверка награды {0}..."),
                ("Claimed Social Toast", "+{0} for {1}!", "+{0} за {1}!"),
                ("Bought Market Toast", "Purchased on market: {0}! ({1})", "Куплено на маркете: {0}! ({1})"),
                ("Delisting Status", "Removing listing {0}...", "Снятие лота {0}..."),
                ("Delisted Toast", "Listing \"{0}\" removed from marketplace.", "Лот «{0}» снят с маркетплейса."),
                ("Listing Status", "Listing {0}...", "Выставление {0}..."),
                ("Listed Unequipped Toast", "Listed \"{0}\" ({1}). Active preset unequipped.", "Лот «{0}» выставлен ({1}). Активный пресет снят."),
                ("Listed Toast", "Listed \"{0}\" for {1}!", "Лот «{0}» выставлен за {1}!"),

                // Pause Player List & Trade UI
                ("Trade", "Trade", "Трейд"),
                ("Trade Header", "Trade", "Обмен"),
                ("Trade Invite Title", "Trade Request", "Предложение обмена"),
                ("Trade Invite Countdown", "{0} wants to trade ({1}s)", "Игрок {0} предлагает обмен ({1}с)"),
                ("Accept", "Accept", "Принять"),
                ("Decline", "Decline", "Отклонить"),
                ("Trade With", "Trade with {0}", "Обмен с {0}"),
                ("Balance Label", "Balance: {0}", "Баланс: {0}"),
                ("My Inventory", "My Inventory", "Мой инвентарь"),
                ("My Offer", "My Offer", "Моё предложение"),
                ("Partner Offer", "Partner Offer", "Предложение партнёра"),
                ("Partner Offer With Name", "{0}'s Offer", "Предложение {0}"),
                ("Add KC Label", "Add KC:", "Добавить KC:"),
                ("Offered KC Label", "Offered KC: {0}", "Предложено KC: {0}"),
                ("Trade No Items", "No items to trade", "Нет предметов для обмена"),
                ("Trade None Selected", "No items selected", "Предметы не выбраны"),
                ("Trade Partner None", "Partner selected no items", "Партнёр не выбрал предметы"),
                ("Trade In Offer", "In Offer", "В сделке"),
                ("Trade Add Item", "+ Add", "+ Добавить"),
                ("Trade Remove Item", "Remove", "Убрать"),
                ("Trade My Confirmed", "Status: Confirmed", "Статус: Подтверждено"),
                ("Trade My Locked", "Status: Locked", "Статус: Зафиксировано"),
                ("Trade My Editing", "Status: Editing", "Статус: Редактирование"),
                ("Trade Partner Confirmed", "Partner: Confirmed", "Партнёр: Подтвердил"),
                ("Trade Partner Locked", "Partner: Locked", "Партнёр: Зафиксировал"),
                ("Trade Partner Choosing", "Partner: Choosing...", "Партнёр: Выбирает..."),
                ("Trade Unlock", "Unlock", "Разблокировать"),
                ("Trade Lock", "Lock", "Зафиксировать"),
                ("Trade Executing", "Executing trade...", "Выполнение обмена..."),
                ("Trade Waiting Partner", "Waiting for partner...", "Ожидание партнёра..."),
                ("Trade Confirm", "Confirm Trade", "Подтвердить обмен"),
                ("Trade Confirm Countdown", "Confirm ({0}s)...", "Подтвердить ({0}с)...")
            };

            SerializedObject so = new SerializedObject(table);
            SerializedProperty entriesProp = so.FindProperty("entries");

            var indexByKey = new Dictionary<string, int>(StringComparer.Ordinal);
            for (int i = 0; i < entriesProp.arraySize; i++)
            {
                string existingKey = entriesProp.GetArrayElementAtIndex(i).FindPropertyRelative("key").stringValue;
                if (!string.IsNullOrEmpty(existingKey) && !indexByKey.ContainsKey(existingKey))
                    indexByKey[existingKey] = i;
            }

            int added = 0;
            int updated = 0;
            for (int i = 0; i < additions.Length; i++)
            {
                var (key, en, ru) = additions[i];
                if (indexByKey.TryGetValue(key, out int existingIdx))
                {
                    SerializedProperty el = entriesProp.GetArrayElementAtIndex(existingIdx);
                    SerializedProperty enProp = el.FindPropertyRelative("english");
                    SerializedProperty ruProp = el.FindPropertyRelative("russian");
                    if (enProp.stringValue != en || ruProp.stringValue != ru)
                    {
                        enProp.stringValue = en;
                        ruProp.stringValue = ru;
                        updated++;
                    }
                }
                else
                {
                    int newIdx = entriesProp.arraySize;
                    entriesProp.InsertArrayElementAtIndex(newIdx);
                    SerializedProperty el = entriesProp.GetArrayElementAtIndex(newIdx);
                    el.FindPropertyRelative("key").stringValue = key;
                    el.FindPropertyRelative("english").stringValue = en;
                    el.FindPropertyRelative("russian").stringValue = ru;
                    indexByKey[key] = newIdx;
                    added++;
                }
            }

            so.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(table);
            AssetDatabase.SaveAssets();
            LocalizationTable.ClearCache();
            Debug.Log($"[Kaplao] LocalizationTable sync complete: +{added} added, {updated} updated (total {entriesProp.arraySize}).");
        }
    }
}
#endif
