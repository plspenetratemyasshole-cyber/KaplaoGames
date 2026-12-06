#if UNITY_EDITOR
using System.Text;
using KaplaoGames.Client;
using KaplaoGames.Network;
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
    public static class MainMenuSceneUiBinder
    {
        const string ScenePath = "Assets/Scenes/MainMenu.unity";

        [MenuItem("Kaplao/Bind UI/Main Menu")]
        public static void BindMainMenuUi()
        {
            Scene scene = EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            Canvas canvas = Object.FindFirstObjectByType<Canvas>();
            if (canvas == null)
            {
                Debug.LogError("[Kaplao] Canvas not found in MainMenu scene.");
                return;
            }

            BindMainMenuUi(canvas, scene);
        }

        public static void BindMainMenuUi(Canvas canvas, Scene scene)
        {
            if (canvas == null) return;

            MainMenuUI menuUi = canvas.GetComponent<MainMenuUI>();
            if (menuUi == null)
                menuUi = canvas.gameObject.AddComponent<MainMenuUI>();

            Transform root = canvas.transform;
            var report = new StringBuilder();
            report.AppendLine("[Kaplao] Main Menu UI bind:");

            SerializedObject serialized = new SerializedObject(menuUi);

            SceneUiBinderUtility.SetObject(serialized, "mainPanel",
                SceneUiBinderUtility.FindRelative(root, "MainPanel")?.gameObject, report, "MainPanel");
            SceneUiBinderUtility.SetObject(serialized, "nicknamePanel",
                SceneUiBinderUtility.FindRelative(root, "NicknamePanel")?.gameObject, report, "NicknamePanel");
            SceneUiBinderUtility.SetObject(serialized, "singlePlayerPanel",
                SceneUiBinderUtility.FindRelative(root, "SinglePlayerPanel")?.gameObject, report, "SinglePlayerPanel");
            SceneUiBinderUtility.SetObject(serialized, "networkPanel",
                SceneUiBinderUtility.FindRelative(root, "NetworkPanel")?.gameObject, report, "NetworkPanel");
            SceneUiBinderUtility.SetObject(serialized, "createWorldNamePanel",
                SceneUiBinderUtility.FindRelative(root, "CreateWorldNamePanel")?.gameObject, report, "CreateWorldNamePanel");
            SceneUiBinderUtility.SetObject(serialized, "deleteWorldConfirmPanel",
                SceneUiBinderUtility.FindRelative(root, "DeleteWorldConfirmPanel")?.gameObject, report, "DeleteWorldConfirmPanel");
            SceneUiBinderUtility.SetObject(serialized, "settingsPanel",
                SceneUiBinderUtility.FindRelative(root, "SettingsPanel")?.gameObject, report, "SettingsPanel (optional)");

            SceneUiBinderUtility.SetObject(serialized, "singlePlayerButton",
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "MainPanel/MainMenuButtonsGroup/SinglePlayerButton") ??
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "MainPanel/SinglePlayerButton"), report, "MainPanel/SinglePlayerButton");
            SceneUiBinderUtility.SetObject(serialized, "networkGameButton",
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "MainPanel/MainMenuButtonsGroup/NetworkGameButton") ??
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "MainPanel/NetworkGameButton"), report, "MainPanel/NetworkGameButton");
            SceneUiBinderUtility.SetObject(serialized, "settingsButton",
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "MainPanel/MainMenuButtonsGroup/SettingsButton") ??
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "MainPanel/SettingsButton"), report, "MainPanel/SettingsButton (optional)");
            SceneUiBinderUtility.SetObject(serialized, "exitButton",
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "MainPanel/MainMenuButtonsGroup/ExitButton") ??
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "MainPanel/ExitButton"), report, "MainPanel/ExitButton");

            SceneUiBinderUtility.SetObject(serialized, "settingsPortInput",
                SceneUiBinderUtility.GetComponentOnPath<TMP_InputField>(root, "SettingsPanel/PortInput"), report, "SettingsPanel/PortInput (optional)");
            SceneUiBinderUtility.SetObject(serialized, "settingsNetworkDropdown",
                SceneUiBinderUtility.GetComponentOnPath<TMP_Dropdown>(root, "SettingsPanel/NetworkDropdown"), report, "SettingsPanel/NetworkDropdown (optional)");
            SceneUiBinderUtility.SetObject(serialized, "settingsTransportDropdown",
                SceneUiBinderUtility.GetComponentOnPath<TMP_Dropdown>(root, "SettingsPanel/TransportDropdown"), report, "SettingsPanel/TransportDropdown (optional)");
            SceneUiBinderUtility.SetObject(serialized, "settingsBackButton",
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "SettingsPanel/BackButton"), report, "SettingsPanel/BackButton (optional)");

            SceneUiBinderUtility.SetObject(serialized, "nicknameInput",
                SceneUiBinderUtility.GetComponentOnPath<TMP_InputField>(root, "NicknamePanel/NicknameInput"), report, "NicknamePanel/NicknameInput");
            SceneUiBinderUtility.SetObject(serialized, "nicknameContinueButton",
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "NicknamePanel/ContinueButton"), report, "NicknamePanel/ContinueButton");
            SceneUiBinderUtility.SetObject(serialized, "nicknameBackButton",
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "NicknamePanel/BackButton"), report, "NicknamePanel/BackButton");

            SceneUiBinderUtility.SetObject(serialized, "singlePlayerBackButton",
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "SinglePlayerPanel/BottomBar/BackButton") ??
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "SinglePlayerPanel/BackButton"), report, "SinglePlayerPanel/BackButton");
            SceneUiBinderUtility.SetObject(serialized, "worldListContent",
                SceneUiBinderUtility.FindRelative(root, "SinglePlayerPanel/WorldScrollView/Viewport/Content"), report, "SinglePlayerPanel/WorldScrollView/Viewport/Content");
            SceneUiBinderUtility.SetObject(serialized, "worldEntryTemplate",
                SceneUiBinderUtility.FindRelative(root, "SinglePlayerPanel/WorldScrollView/Viewport/Content/WorldEntryTemplate")?.gameObject, report, "WorldEntryTemplate");
            SceneUiBinderUtility.SetObject(serialized, "worldActionsBar",
                SceneUiBinderUtility.FindRelative(root, "SinglePlayerPanel/WorldActionsBar")?.gameObject, report, "SinglePlayerPanel/WorldActionsBar");
            SceneUiBinderUtility.SetObject(serialized, "worldPlayButton",
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "SinglePlayerPanel/WorldActionsBar/PlayButton"), report, "SinglePlayerPanel/WorldActionsBar/PlayButton");
            SceneUiBinderUtility.SetObject(serialized, "worldDeleteButton",
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "SinglePlayerPanel/WorldActionsBar/DeleteButton"), report, "SinglePlayerPanel/WorldActionsBar/DeleteButton");
            SceneUiBinderUtility.SetObject(serialized, "openSavesFolderButton",
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "SinglePlayerPanel/BottomBar/OpenSavesFolderButton"), report, "SinglePlayerPanel/BottomBar/OpenSavesFolderButton");
            SceneUiBinderUtility.SetObject(serialized, "createNewWorldButton",
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "SinglePlayerPanel/BottomBar/CreateNewWorldButton"), report, "SinglePlayerPanel/BottomBar/CreateNewWorldButton");
            var emptyWorldsTmp = SceneUiBinderUtility.GetComponentOnPath<TextMeshProUGUI>(root, "SinglePlayerPanel/Title2") ??
                                 SceneUiBinderUtility.GetComponentOnPath<TextMeshProUGUI>(root, "SinglePlayerPanel/EmptyStateLabel");
            if (emptyWorldsTmp != null)
                emptyWorldsTmp.raycastTarget = false;
            SceneUiBinderUtility.SetObject(serialized, "emptyWorldsLabel", emptyWorldsTmp, report, "SinglePlayerPanel/Title2");

            SceneUiBinderUtility.SetObject(serialized, "worldNameInput",
                SceneUiBinderUtility.GetComponentOnPath<TMP_InputField>(root, "CreateWorldNamePanel/WorldNameInput"), report, "CreateWorldNamePanel/WorldNameInput");
            SceneUiBinderUtility.SetObject(serialized, "createWorldContinueButton",
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "CreateWorldNamePanel/ContinueButton"), report, "CreateWorldNamePanel/ContinueButton");
            SceneUiBinderUtility.SetObject(serialized, "createWorldBackButton",
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "CreateWorldNamePanel/BackButton"), report, "CreateWorldNamePanel/BackButton");

            SceneUiBinderUtility.SetObject(serialized, "confirmDeleteWorldButton",
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "DeleteWorldConfirmPanel/DialogBox/ConfirmDeleteButton"), report, "DeleteWorldConfirmPanel/DialogBox/ConfirmDeleteButton");
            SceneUiBinderUtility.SetObject(serialized, "cancelDeleteWorldButton",
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "DeleteWorldConfirmPanel/DialogBox/CancelButton"), report, "DeleteWorldConfirmPanel/DialogBox/CancelButton");

            SceneUiBinderUtility.SetObject(serialized, "networkStatusText",
                SceneUiBinderUtility.GetComponentOnPath<TextMeshProUGUI>(root, "NetworkPanel/StatusText"), report, "NetworkPanel/StatusText");
            SceneUiBinderUtility.SetObject(serialized, "serverListContent",
                SceneUiBinderUtility.FindRelative(root, "NetworkPanel/ServerScrollView/Viewport/Content"), report, "NetworkPanel/ServerScrollView/Viewport/Content");
            SceneUiBinderUtility.SetObject(serialized, "serverEntryTemplate",
                SceneUiBinderUtility.FindRelative(root, "NetworkPanel/ServerScrollView/Viewport/Content/ServerEntryTemplate")?.gameObject, report, "ServerEntryTemplate");
            SceneUiBinderUtility.SetObject(serialized, "refreshServersButton",
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "NetworkPanel/RefreshButton"), report, "NetworkPanel/RefreshButton");
            SceneUiBinderUtility.SetObject(serialized, "ipInput",
                SceneUiBinderUtility.GetComponentOnPath<TMP_InputField>(root, "NetworkPanel/IPInput"), report, "NetworkPanel/IPInput");
            SceneUiBinderUtility.SetObject(serialized, "connectDirectlyButton",
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "NetworkPanel/ConnectDirectlyButton"), report, "NetworkPanel/ConnectDirectlyButton");
            SceneUiBinderUtility.SetObject(serialized, "networkBackButton",
                SceneUiBinderUtility.GetComponentOnPath<Button>(root, "NetworkPanel/BackButton"), report, "NetworkPanel/BackButton");

            KaplaoNetworkManager networkManager = Object.FindFirstObjectByType<KaplaoNetworkManager>();
            SceneUiBinderUtility.SetObject(serialized, "networkManager", networkManager, report, "KaplaoNetworkManager");

            serialized.ApplyModifiedPropertiesWithoutUndo();
            SceneUiBinderUtility.MarkDirty(menuUi, scene);

            KaplaoBrowseLevelsUi browseUi = canvas.GetComponentInChildren<KaplaoBrowseLevelsUi>(true);
            if (browseUi != null)
            {
                SerializedObject browseSer = new SerializedObject(browseUi);
                Button browseBtn = SceneUiBinderUtility.GetComponentOnPath<Button>(root, "MainPanel/MainMenuButtonsGroup/BrowseLevelsButton") ??
                                  SceneUiBinderUtility.GetComponentOnPath<Button>(root, "MainPanel/BrowseLevelsButton");
                SceneUiBinderUtility.SetObject(browseSer, "browseButton", browseBtn, report, "KaplaoBrowseLevelsUi/browseButton");
                browseSer.ApplyModifiedPropertiesWithoutUndo();
                SceneUiBinderUtility.MarkDirty(browseUi, scene);
            }

            KaplaoShopUi shopUi = canvas.GetComponentInChildren<KaplaoShopUi>(true);
            if (shopUi != null)
            {
                SerializedObject shopSer = new SerializedObject(shopUi);
                Button shopBtn = SceneUiBinderUtility.GetComponentOnPath<Button>(root, "MainPanel/MainMenuButtonsGroup/ShopButton") ??
                                 SceneUiBinderUtility.GetComponentOnPath<Button>(root, "MainPanel/ShopButton");
                Transform shopPanelT = SceneUiBinderUtility.FindRelative(root, "ShopPanel");

                SceneUiBinderUtility.SetObject(shopSer, "shopButton", shopBtn, report, "KaplaoShopUi/shopButton");
                SceneUiBinderUtility.SetObject(shopSer, "panelRoot", shopPanelT?.gameObject, report, "KaplaoShopUi/ShopPanel");
                if (shopPanelT != null)
                {
                    SceneUiBinderUtility.SetObject(shopSer, "balanceLabel",
                        SceneUiBinderUtility.GetComponentOnPath<TextMeshProUGUI>(shopPanelT, "Header/BalancePill/BalanceText"), report, "ShopPanel/BalanceText");
                    SceneUiBinderUtility.SetObject(shopSer, "refreshButton",
                        SceneUiBinderUtility.GetComponentOnPath<Button>(shopPanelT, "Header/RefreshButton"), report, "ShopPanel/RefreshButton");
                    SceneUiBinderUtility.SetObject(shopSer, "closeButton",
                        SceneUiBinderUtility.GetComponentOnPath<Button>(shopPanelT, "Header/CloseButton"), report, "ShopPanel/CloseButton");
                    SceneUiBinderUtility.SetObject(shopSer, "tabsRow",
                        SceneUiBinderUtility.FindRelative(shopPanelT, "TabsRow")?.gameObject, report, "ShopPanel/TabsRow");
                    SceneUiBinderUtility.SetObject(shopSer, "tabShopButton",
                        SceneUiBinderUtility.GetComponentOnPath<Button>(shopPanelT, "TabsRow/TabShopButton"), report, "ShopPanel/TabShopButton");
                    SceneUiBinderUtility.SetObject(shopSer, "tabInventoryButton",
                        SceneUiBinderUtility.GetComponentOnPath<Button>(shopPanelT, "TabsRow/TabInventoryButton"), report, "ShopPanel/TabInventoryButton");
                    SceneUiBinderUtility.SetObject(shopSer, "tabRewardsButton",
                        SceneUiBinderUtility.GetComponentOnPath<Button>(shopPanelT, "TabsRow/TabRewardsButton"), report, "ShopPanel/TabRewardsButton");
                    SceneUiBinderUtility.SetObject(shopSer, "tabMarketButton",
                        SceneUiBinderUtility.GetComponentOnPath<Button>(shopPanelT, "TabsRow/TabMarketButton"), report, "ShopPanel/TabMarketButton");
                    SceneUiBinderUtility.SetObject(shopSer, "scrollRect",
                        SceneUiBinderUtility.GetComponentOnPath<ScrollRect>(shopPanelT, "ShopScrollView"), report, "ShopPanel/ShopScrollView");
                    SceneUiBinderUtility.SetObject(shopSer, "listContent",
                        SceneUiBinderUtility.FindRelative(shopPanelT, "ShopScrollView/Viewport/Content"), report, "ShopPanel/Content");
                    SceneUiBinderUtility.SetObject(shopSer, "guestNoticeRoot",
                        SceneUiBinderUtility.FindRelative(shopPanelT, "GuestNoticePanel")?.gameObject, report, "ShopPanel/GuestNoticePanel");
                    SceneUiBinderUtility.SetObject(shopSer, "guestSignInButton",
                        SceneUiBinderUtility.GetComponentOnPath<Button>(shopPanelT, "GuestNoticePanel/SignInButton"), report, "ShopPanel/SignInButton");
                    SceneUiBinderUtility.SetObject(shopSer, "statusLabel",
                        SceneUiBinderUtility.GetComponentOnPath<TextMeshProUGUI>(shopPanelT, "StatusLabel"), report, "ShopPanel/StatusLabel");
                }
                shopSer.ApplyModifiedPropertiesWithoutUndo();
                SceneUiBinderUtility.MarkDirty(shopUi, scene);
            }

            EnsureShopLocalizedLabels(root, scene);
            EnsureDuelLobbyWired(canvas, root, scene, report);
            Debug.Log(report.ToString());
        }

        static void EnsureDuelLobbyWired(Canvas canvas, Transform root, Scene scene, System.Text.StringBuilder report)
        {
            if (canvas == null || root == null)
                return;

            Transform group = root.Find("MainPanel/MainMenuButtonsGroup") ?? root.Find("MainPanel");
            Button duelsBtn = SceneUiBinderUtility.GetComponentOnPath<Button>(root, "MainPanel/MainMenuButtonsGroup/DuelsButton") ??
                              SceneUiBinderUtility.GetComponentOnPath<Button>(root, "MainPanel/DuelsButton");

            if (duelsBtn == null && group != null)
            {
                Transform shopT = group.Find("ShopButton");
                if (shopT != null)
                {
                    GameObject clone = Object.Instantiate(shopT.gameObject, group);
                    clone.name = "DuelsButton";
                    clone.transform.SetSiblingIndex(shopT.GetSiblingIndex() + 1);
                    duelsBtn = clone.GetComponent<Button>();
                    var tmp = clone.GetComponentInChildren<TextMeshProUGUI>(true);
                    if (tmp != null)
                        tmp.text = "Duels";
                    SceneUiBinderUtility.MarkDirty(clone, scene);
                }
            }

            KaplaoDuelLobbyUi duelUi = canvas.GetComponentInChildren<KaplaoDuelLobbyUi>(true);
            if (duelUi == null)
            {
                duelUi = canvas.gameObject.AddComponent<KaplaoDuelLobbyUi>();
                SceneUiBinderUtility.MarkDirty(duelUi, scene);
            }

            if (duelsBtn != null)
            {
                SerializedObject duelSer = new SerializedObject(duelUi);
                SceneUiBinderUtility.SetObject(duelSer, "duelsButton", duelsBtn, report, "KaplaoDuelLobbyUi/duelsButton");
                duelSer.ApplyModifiedPropertiesWithoutUndo();
                SceneUiBinderUtility.MarkDirty(duelUi, scene);

                BindLocalizedText(duelsBtn.transform.Find("Text"), "Duels", scene);
            }
        }

        public static void EnsureShopLocalizedLabels(Transform root, Scene scene)
        {
            if (root == null)
                return;

            BindLocalizedText(
                root.Find("MainPanel/MainMenuButtonsGroup/ShopButton/Text") ??
                root.Find("MainPanel/ShopButton/Text"),
                "Shop & Rewards",
                scene);

            Transform shopPanel = root.Find("ShopPanel");
            if (shopPanel == null)
                return;

            BindLocalizedText(shopPanel.Find("Header/Title"), "KapCoins Shop", scene);
            BindLocalizedText(shopPanel.Find("Header/RefreshButton/Text"), "Refresh", scene);
            BindLocalizedText(shopPanel.Find("Header/CloseButton/Text"), "Close", scene);
            BindLocalizedText(shopPanel.Find("TabsRow/TabShopButton/Text"), "Shop", scene);
            BindLocalizedText(shopPanel.Find("TabsRow/TabInventoryButton/Text"), "Inventory", scene);
            BindLocalizedText(shopPanel.Find("TabsRow/TabRewardsButton/Text"), "Rewards", scene);
            BindLocalizedText(shopPanel.Find("TabsRow/TabMarketButton/Text"), "Marketplace", scene);
            BindLocalizedText(shopPanel.Find("GuestNoticePanel/GuestMessage"), "Shop Guest Notice", scene);
            BindLocalizedText(shopPanel.Find("GuestNoticePanel/SignInButton/Text"), "Shop Sign In", scene);
        }

        static void BindLocalizedText(Transform target, string key, Scene scene)
        {
            if (target == null || string.IsNullOrWhiteSpace(key))
                return;

            TextMeshProUGUI tmp = target.GetComponent<TextMeshProUGUI>();
            if (tmp == null)
                return;

            LocalizedText loc = target.GetComponent<LocalizedText>() ?? target.gameObject.AddComponent<LocalizedText>();
            SerializedObject so = new SerializedObject(loc);
            SerializedProperty keyProp = so.FindProperty("localizationKey");
            if (keyProp != null && keyProp.stringValue != key)
            {
                keyProp.stringValue = key;
                so.ApplyModifiedPropertiesWithoutUndo();
                SceneUiBinderUtility.MarkDirty(loc, scene);
            }

            string localized = GameLocalization.Get(key);
            if (!string.IsNullOrWhiteSpace(localized) && tmp.text != localized)
            {
                tmp.text = localized;
                SceneUiBinderUtility.MarkDirty(tmp, scene);
            }
        }
    }
}
#endif
