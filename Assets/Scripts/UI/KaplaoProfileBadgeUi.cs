using TMPro;
using UnityEngine;
using UnityEngine.UI;
using KaplaoGames.Client;
using KaplaoGames.Shared;
using KaplaoGames.UI.Theme;

namespace KaplaoGames.UI
{
    /// <summary>
    /// Player profile badge widget in MainMenu (Top-Right of MainPanel).
    /// Styled in Arcade Neo-Brutalism (DESIGN.md): sharp corners, 2px ink border, 4px hard shadow, no pills.
    /// </summary>
    [DisallowMultipleComponent]
    [AddComponentMenu("Kaplao/UI/Profile Badge UI")]
    public class KaplaoProfileBadgeUi : MonoBehaviour
    {
        [SerializeField] Image avatarImage;
        [SerializeField] TextMeshProUGUI avatarLetterText;
        [SerializeField] TextMeshProUGUI nicknameLabel;
        [SerializeField] TextMeshProUGUI statusLabel;
        [SerializeField] Image statusIndicatorDot;
        [SerializeField] Button badgeButton;
        [SerializeField] GameObject coinsPillObject;
        [SerializeField] TextMeshProUGUI coinsLabel;

        string lastNickname = string.Empty;
        bool lastSignedIn;
        long lastBalance = -1;

        void Awake()
        {
            EnsureVisualHierarchy();

            if (badgeButton == null)
                badgeButton = GetComponent<Button>();

            if (badgeButton != null)
            {
                badgeButton.onClick.RemoveListener(OnBadgeClicked);
                badgeButton.onClick.AddListener(OnBadgeClicked);
            }
        }

        public void EnsureVisualHierarchy()
        {
            bool signedIn = IsSignedIn();
            RectTransform rootRect = GetComponent<RectTransform>();
            if (rootRect != null)
            {
                rootRect.anchorMin = new Vector2(1f, 1f);
                rootRect.anchorMax = new Vector2(1f, 1f);
                rootRect.pivot = new Vector2(1f, 1f);
                rootRect.anchoredPosition = new Vector2(-24f, -86f);
                rootRect.sizeDelta = new Vector2(signedIn ? 344f : 240f, 56f);
            }

            Image bg = GetComponent<Image>();
            if (bg == null)
                bg = gameObject.AddComponent<Image>();
            bg.sprite = KaplaoUiSprites.Rect(4);
            bg.type = Image.Type.Sliced;
            bg.pixelsPerUnitMultiplier = 1f;
            bg.color = KaplaoUiTheme.TokenSurfacePanel;
            bg.raycastTarget = true;

            KaplaoUiStyler.EnsureChildBorder(transform, 4, 2, KaplaoUiTheme.TokenInkBorder);
            Shadow hardShadow = KaplaoUiStyler.EnsureHardShadow(gameObject, new Vector2(4f, -4f), KaplaoUiTheme.TokenInkBorder);

            if (badgeButton == null)
                badgeButton = GetComponent<Button>() ?? gameObject.AddComponent<Button>();
            badgeButton.transition = Selectable.Transition.None;

            UiButtonLeanScale scale = GetComponent<UiButtonLeanScale>();
            if (scale == null)
                scale = gameObject.AddComponent<UiButtonLeanScale>();
            scale.SetButtonColors(
                KaplaoUiTheme.TokenSurfacePanel,
                KaplaoUiTheme.TokenSurfaceRaised,
                KaplaoUiTheme.TokenBgVoid,
                KaplaoUiTheme.TokenInkBorder);
            scale.SetScale(1f, 1f);
            scale.SetPressDisplacement(true);
            scale.SetShadow(hardShadow, new Vector2(4f, -4f), enabled: true);

            // Sharp Square Avatar Stamp
            Transform avatarTrans = transform.Find("AvatarCircle");
            GameObject avatarObj;
            if (avatarTrans == null)
            {
                avatarObj = new GameObject("AvatarCircle", typeof(RectTransform), typeof(Image));
                avatarObj.transform.SetParent(transform, false);
            }
            else
            {
                avatarObj = avatarTrans.gameObject;
            }
            RectTransform avRect = avatarObj.GetComponent<RectTransform>();
            avRect.anchorMin = new Vector2(0f, 0.5f);
            avRect.anchorMax = new Vector2(0f, 0.5f);
            avRect.pivot = new Vector2(0f, 0.5f);
            avRect.anchoredPosition = new Vector2(10f, 0f);
            avRect.sizeDelta = new Vector2(36f, 36f);

            avatarImage = avatarObj.GetComponent<Image>();
            avatarImage.sprite = KaplaoUiSprites.Rect(2);
            avatarImage.type = Image.Type.Sliced;
            avatarImage.color = KaplaoUiTheme.TokenAccentPrimary;
            avatarImage.raycastTarget = false;
            KaplaoUiStyler.EnsureChildBorder(avatarObj.transform, 2, 2, KaplaoUiTheme.TokenInkBorder);

            Transform letterTrans = avatarObj.transform.Find("AvatarLetter");
            GameObject letterObj;
            if (letterTrans == null)
            {
                letterObj = new GameObject("AvatarLetter", typeof(RectTransform), typeof(TextMeshProUGUI));
                letterObj.transform.SetParent(avatarObj.transform, false);
            }
            else
            {
                letterObj = letterTrans.gameObject;
            }
            RectTransform letRect = letterObj.GetComponent<RectTransform>();
            letRect.anchorMin = Vector2.zero;
            letRect.anchorMax = Vector2.one;
            letRect.offsetMin = Vector2.zero;
            letRect.offsetMax = Vector2.zero;

            avatarLetterText = letterObj.GetComponent<TextMeshProUGUI>();
            avatarLetterText.alignment = TextAlignmentOptions.Center;
            avatarLetterText.fontSize = 16f;
            avatarLetterText.fontStyle = FontStyles.Bold;
            avatarLetterText.color = KaplaoUiTheme.TokenTextOnAccent;
            avatarLetterText.raycastTarget = false;

            // Nickname Label
            Transform nickTrans = transform.Find("NicknameLabel");
            GameObject nickObj;
            if (nickTrans == null)
            {
                nickObj = new GameObject("NicknameLabel", typeof(RectTransform), typeof(TextMeshProUGUI));
                nickObj.transform.SetParent(transform, false);
            }
            else
            {
                nickObj = nickTrans.gameObject;
            }
            RectTransform nickRect = nickObj.GetComponent<RectTransform>();
            nickRect.anchorMin = new Vector2(0f, 0.5f);
            nickRect.anchorMax = new Vector2(1f, 1f);
            nickRect.pivot = new Vector2(0f, 0.5f);
            nickRect.offsetMin = new Vector2(56f, 2f);
            nickRect.offsetMax = new Vector2(signedIn ? -116f : -12f, -6f);

            nicknameLabel = nickObj.GetComponent<TextMeshProUGUI>();
            nicknameLabel.fontSize = 16f;
            nicknameLabel.fontStyle = FontStyles.Bold;
            nicknameLabel.color = KaplaoUiTheme.TokenTextPrimary;
            nicknameLabel.alignment = TextAlignmentOptions.MidlineLeft;
            nicknameLabel.overflowMode = TextOverflowModes.Ellipsis;
            nicknameLabel.textWrappingMode = TextWrappingModes.NoWrap;
            nicknameLabel.raycastTarget = false;

            // Status Container
            Transform statusContainerTrans = transform.Find("StatusContainer");
            GameObject statusContObj;
            if (statusContainerTrans == null)
            {
                statusContObj = new GameObject("StatusContainer", typeof(RectTransform));
                statusContObj.transform.SetParent(transform, false);
            }
            else
            {
                statusContObj = statusContainerTrans.gameObject;
            }
            RectTransform scRect = statusContObj.GetComponent<RectTransform>();
            scRect.anchorMin = new Vector2(0f, 0f);
            scRect.anchorMax = new Vector2(1f, 0.5f);
            scRect.pivot = new Vector2(0f, 0.5f);
            scRect.offsetMin = new Vector2(56f, 6f);
            scRect.offsetMax = new Vector2(signedIn ? -116f : -12f, -2f);

            // Sharp Status Square
            Transform dotTrans = statusContObj.transform.Find("StatusDot");
            GameObject dotObj;
            if (dotTrans == null)
            {
                dotObj = new GameObject("StatusDot", typeof(RectTransform), typeof(Image));
                dotObj.transform.SetParent(statusContObj.transform, false);
            }
            else
            {
                dotObj = dotTrans.gameObject;
            }
            RectTransform dotRect = dotObj.GetComponent<RectTransform>();
            dotRect.anchorMin = new Vector2(0f, 0.5f);
            dotRect.anchorMax = new Vector2(0f, 0.5f);
            dotRect.pivot = new Vector2(0f, 0.5f);
            dotRect.anchoredPosition = new Vector2(0f, 0f);
            dotRect.sizeDelta = new Vector2(8f, 8f);

            statusIndicatorDot = dotObj.GetComponent<Image>();
            statusIndicatorDot.sprite = KaplaoUiSprites.Rect(0);
            statusIndicatorDot.type = Image.Type.Simple;
            statusIndicatorDot.color = KaplaoUiTheme.TokenAccentSuccess;
            statusIndicatorDot.raycastTarget = false;

            // Status Text
            Transform statTextTrans = statusContObj.transform.Find("StatusLabel");
            GameObject statTextObj;
            if (statTextTrans == null)
            {
                statTextObj = new GameObject("StatusLabel", typeof(RectTransform), typeof(TextMeshProUGUI));
                statTextObj.transform.SetParent(statusContObj.transform, false);
            }
            else
            {
                statTextObj = statTextTrans.gameObject;
            }
            RectTransform stRect = statTextObj.GetComponent<RectTransform>();
            stRect.anchorMin = new Vector2(0f, 0f);
            stRect.anchorMax = new Vector2(1f, 1f);
            stRect.offsetMin = new Vector2(14f, 0f);
            stRect.offsetMax = Vector2.zero;

            statusLabel = statTextObj.GetComponent<TextMeshProUGUI>();
            statusLabel.fontSize = 12f;
            statusLabel.color = KaplaoUiTheme.TokenTextMuted;
            statusLabel.alignment = TextAlignmentOptions.MidlineLeft;
            statusLabel.raycastTarget = false;

            // Sharp KapCoins Tag (0px corners, #FFE600 fill, #09090B text, 2px black border)
            Transform pillTrans = transform.Find("CoinsPill");
            if (pillTrans == null)
            {
                coinsPillObject = new GameObject("CoinsPill", typeof(RectTransform), typeof(Image));
                coinsPillObject.transform.SetParent(transform, false);
            }
            else
            {
                coinsPillObject = pillTrans.gameObject;
            }

            RectTransform pillRt = coinsPillObject.GetComponent<RectTransform>();
            pillRt.anchorMin = new Vector2(1f, 0.5f);
            pillRt.anchorMax = new Vector2(1f, 0.5f);
            pillRt.pivot = new Vector2(1f, 0.5f);
            pillRt.anchoredPosition = new Vector2(-10f, 0f);
            pillRt.sizeDelta = new Vector2(96f, 28f);

            Image pillImg = coinsPillObject.GetComponent<Image>();
            pillImg.sprite = KaplaoUiSprites.Rect(0);
            pillImg.type = Image.Type.Sliced;
            pillImg.color = KaplaoUiTheme.TokenAccentPrimary;
            pillImg.raycastTarget = false;

            KaplaoUiStyler.EnsureChildBorder(
                coinsPillObject.transform,
                0,
                2,
                KaplaoUiTheme.TokenInkBorder);

            Transform coinsTxtTrans = coinsPillObject.transform.Find("CoinsLabel");
            GameObject coinsTxtObj;
            if (coinsTxtTrans == null)
            {
                coinsTxtObj = new GameObject("CoinsLabel", typeof(RectTransform), typeof(TextMeshProUGUI));
                coinsTxtObj.transform.SetParent(coinsPillObject.transform, false);
            }
            else
            {
                coinsTxtObj = coinsTxtTrans.gameObject;
            }

            RectTransform ctRt = coinsTxtObj.GetComponent<RectTransform>();
            ctRt.anchorMin = Vector2.zero;
            ctRt.anchorMax = Vector2.one;
            ctRt.offsetMin = new Vector2(6f, 0f);
            ctRt.offsetMax = new Vector2(-6f, 0f);

            coinsLabel = coinsTxtObj.GetComponent<TextMeshProUGUI>();
            coinsLabel.fontSize = 12f;
            coinsLabel.fontStyle = FontStyles.Bold;
            coinsLabel.color = KaplaoUiTheme.TokenTextOnAccent;
            coinsLabel.alignment = TextAlignmentOptions.Center;
            coinsLabel.textWrappingMode = TextWrappingModes.NoWrap;
            coinsLabel.raycastTarget = false;

            coinsPillObject.SetActive(signedIn);
        }

        void OnEnable()
        {
            PlayerSession.NicknamePresetChanged += Refresh;
            KaplaoNicknamePresetCatalog.Changed += Refresh;
            KaplaoEconomyService.EconomyUpdated += Refresh;
            LanguagePreference.Changed += Refresh;
            Refresh();
        }

        void OnDisable()
        {
            PlayerSession.NicknamePresetChanged -= Refresh;
            KaplaoNicknamePresetCatalog.Changed -= Refresh;
            KaplaoEconomyService.EconomyUpdated -= Refresh;
            LanguagePreference.Changed -= Refresh;
        }

        void Update()
        {
            string currentNick = PlayerSession.Nickname ?? string.Empty;
            bool signedIn = IsSignedIn();
            long bal = KaplaoEconomyService.CachedBalance;

            if (currentNick != lastNickname || signedIn != lastSignedIn || bal != lastBalance)
            {
                Refresh();
            }
        }

        public void Refresh()
        {
            string rawNick = PlayerSession.Nickname ?? string.Empty;
            string nick = string.IsNullOrWhiteSpace(rawNick)
                ? GameLocalization.Get("Guest")
                : rawNick;

            lastNickname = rawNick;
            bool signedIn = IsSignedIn();
            lastSignedIn = signedIn;
            long balance = KaplaoEconomyService.CachedBalance;
            lastBalance = balance;

            RectTransform rootRect = GetComponent<RectTransform>();
            if (rootRect != null)
                rootRect.sizeDelta = new Vector2(signedIn ? 344f : 240f, 56f);

            if (nicknameLabel != null)
            {
                RectTransform nickRt = nicknameLabel.GetComponent<RectTransform>();
                if (nickRt != null)
                    nickRt.offsetMax = new Vector2(signedIn ? -116f : -12f, -6f);

                nicknameLabel.text = nick;
                NicknameStyle.Apply(nicknameLabel, PlayerSession.AccountEmail, PlayerSession.CachedNicknamePreset);
            }

            Transform sc = transform.Find("StatusContainer");
            if (sc != null && sc.TryGetComponent(out RectTransform scRt))
                scRt.offsetMax = new Vector2(signedIn ? -116f : -12f, -2f);

            if (avatarLetterText != null)
                avatarLetterText.text = nick.Length > 0 ? nick.Substring(0, 1).ToUpperInvariant() : "G";

            if (statusLabel != null)
            {
                statusLabel.text = signedIn
                    ? GameLocalization.Get("Signed in")
                    : GameLocalization.Get("Guest • Sign in");
                statusLabel.color = signedIn
                    ? KaplaoUiTheme.TokenAccentSuccess
                    : KaplaoUiTheme.TokenTextMuted;
            }

            if (statusIndicatorDot != null)
            {
                statusIndicatorDot.color = signedIn
                    ? KaplaoUiTheme.TokenAccentSuccess
                    : KaplaoUiTheme.TokenTextDisabled;
            }

            if (coinsPillObject != null)
            {
                coinsPillObject.SetActive(signedIn);
                if (coinsLabel != null && signedIn)
                    coinsLabel.text = KaplaoEconomyService.FormatKc(balance);
            }
        }

        bool IsSignedIn()
        {
            return PlayerSession.IsLoggedIn;
        }

        void OnBadgeClicked()
        {
            MainMenuUI menu = FindFirstObjectByType<MainMenuUI>();
            if (menu != null)
            {
                menu.ShowSettingsPanel();
            }
            else
            {
                Transform settings = transform.root.Find("SettingsPanel");
                if (settings != null)
                    settings.gameObject.SetActive(true);
            }
        }
    }
}
