using System.Collections;
using KaplaoGames.Client;
using KaplaoGames.Network;
using KaplaoGames.Server;
using KaplaoGames.Shared;
using KaplaoGames.UI.Theme;
using Mirror;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace KaplaoGames.UI
{
    /// <summary>
    /// Displays a sharp Neo-Brutalist banner whenever the local player's role or host game mode changes.
    /// </summary>
    [DisallowMultipleComponent]
    [AddComponentMenu("Kaplao/UI/Mode Banner HUD")]
    public class KaplaoModeBannerHud : MonoBehaviour
    {
        [SerializeField] RectTransform bannerRoot;
        [SerializeField] Image bannerBackground;
        [SerializeField] Image bannerAccentDot;
        [SerializeField] TextMeshProUGUI bannerText;

        string lastReportedKey;
        Coroutine hideRoutine;
        int activeTweenId = -1;

        static readonly Color ColorUsual = KaplaoUiTheme.TokenAccentSuccess;  // #22C55E
        static readonly Color ColorCreate = KaplaoUiTheme.TokenAccentPrimary; // #FFE600
        static readonly Color ColorCode = KaplaoUiTheme.RarityEpic;           // #D946EF
        static readonly Color ColorRunner = KaplaoUiTheme.RarityLegendary;    // #FF9500

        void Awake()
        {
            EnsureUi();
            if (bannerBackground != null) bannerBackground.raycastTarget = false;
            if (bannerAccentDot != null) bannerAccentDot.raycastTarget = false;
            if (bannerText != null) bannerText.raycastTarget = false;
            if (bannerRoot != null)
                bannerRoot.gameObject.SetActive(false);
        }

        void OnEnable()
        {
            KaplaoLocalGameModePredictor.Changed += OnModeChanged;
            StartCoroutine(WatchPlayerRoleRoutine());
        }

        void OnDisable()
        {
            KaplaoLocalGameModePredictor.Changed -= OnModeChanged;
            CancelActiveTweens();
        }

        void OnModeChanged(HostGameMode mode)
        {
            CheckAndDisplayMode();
        }

        IEnumerator WatchPlayerRoleRoutine()
        {
            while (enabled)
            {
                CheckAndDisplayMode();
                yield return new WaitForSecondsRealtime(0.25f);
            }
        }

        static HostGameMode ResolveKaplaoGameMode()
        {
            if (NetworkClient.localPlayer != null &&
                NetworkClient.localPlayer.TryGetComponent(out KaplaoCursorServer cursorServer))
            {
                return KaplaoLocalGameModePredictor.GetEffective(cursorServer);
            }
            return HostGameMode.Usual;
        }

        void CheckAndDisplayMode()
        {
            PlayerRole? role = LocalPlayerRole.GetOrNull();
            if (!role.HasValue) return;

            string key;
            string label;
            Color color;

            if (role.Value == PlayerRole.Runner)
            {
                key = "Runner";
                label = "MODE: RUNNER";
                color = ColorRunner;
            }
            else
            {
                HostGameMode mode = ResolveKaplaoGameMode();

                switch (mode)
                {
                    case HostGameMode.Create:
                        key = "Create";
                        label = "MODE: CREATE";
                        color = ColorCreate;
                        break;
                    case HostGameMode.Code:
                        key = "Code";
                        label = "MODE: CODE";
                        color = ColorCode;
                        break;
                    default:
                        key = "Usual";
                        label = "MODE: USUAL";
                        color = ColorUsual;
                        break;
                }
            }

            if (key == lastReportedKey)
                return;

            lastReportedKey = key;
            ShowBanner(label, color);
        }

        public void ShowBanner(string text, Color accentColor)
        {
            EnsureUi();
            if (bannerRoot == null) return;

            if (bannerText != null)
                bannerText.text = text;

            if (bannerAccentDot != null)
                bannerAccentDot.color = accentColor;

            CancelActiveTweens();
            bannerRoot.gameObject.SetActive(true);

            bannerRoot.anchoredPosition = new Vector2(0f, 52f);
            activeTweenId = LeanTween.value(bannerRoot.gameObject, 52f, -24f, 0.14f)
                .setEaseOutBack()
                .setIgnoreTimeScale(true)
                .setOnUpdate((float y) =>
                {
                    if (bannerRoot != null)
                        bannerRoot.anchoredPosition = new Vector2(0f, y);
                }).id;

            if (hideRoutine != null)
                StopCoroutine(hideRoutine);

            hideRoutine = StartCoroutine(AutoDismissRoutine());
        }

        IEnumerator AutoDismissRoutine()
        {
            yield return new WaitForSecondsRealtime(1.4f);

            CancelActiveTweens();
            if (bannerRoot != null && bannerRoot.gameObject.activeInHierarchy)
            {
                activeTweenId = LeanTween.value(bannerRoot.gameObject, bannerRoot.anchoredPosition.y, 52f, 0.12f)
                    .setEaseInQuad()
                    .setIgnoreTimeScale(true)
                    .setOnUpdate((float y) =>
                    {
                        if (bannerRoot != null)
                            bannerRoot.anchoredPosition = new Vector2(0f, y);
                    })
                    .setOnComplete(() =>
                    {
                        if (bannerRoot != null)
                            bannerRoot.gameObject.SetActive(false);
                    }).id;
            }
        }

        void CancelActiveTweens()
        {
            if (activeTweenId >= 0)
            {
                LeanTween.cancel(activeTweenId);
                activeTweenId = -1;
            }
            if (hideRoutine != null)
            {
                StopCoroutine(hideRoutine);
                hideRoutine = null;
            }
        }

        void EnsureUi()
        {
            if (bannerRoot != null) return;

            Canvas canvas = GetComponent<Canvas>() ?? GetComponentInParent<Canvas>() ?? FindFirstObjectByType<Canvas>();
            if (canvas == null) return;

            Transform existing = canvas.transform.Find("KaplaoModeBanner");
            GameObject rootObj;
            if (existing != null)
            {
                rootObj = existing.gameObject;
            }
            else
            {
                rootObj = new GameObject("KaplaoModeBanner", typeof(RectTransform));
                rootObj.transform.SetParent(canvas.transform, false);
            }

            bannerRoot = rootObj.GetComponent<RectTransform>();
            bannerRoot.anchorMin = new Vector2(0.5f, 1f);
            bannerRoot.anchorMax = new Vector2(0.5f, 1f);
            bannerRoot.pivot = new Vector2(0.5f, 1f);
            bannerRoot.anchoredPosition = new Vector2(0f, 52f);
            bannerRoot.sizeDelta = new Vector2(220f, 38f);

            bannerBackground = rootObj.GetComponent<Image>() ?? rootObj.AddComponent<Image>();
            bannerBackground.sprite = KaplaoUiSprites.Rect(2);
            bannerBackground.type = Image.Type.Sliced;
            bannerBackground.color = KaplaoUiTheme.TokenSurfacePanel;
            bannerBackground.raycastTarget = false;

            KaplaoUiStyler.EnsureChildBorder(rootObj.transform, 2, 2, KaplaoUiTheme.TokenInkBorder);
            KaplaoUiStyler.EnsureHardShadow(rootObj, new Vector2(4f, -4f), KaplaoUiTheme.TokenInkBorder);

            Transform dotTrans = rootObj.transform.Find("Dot");
            GameObject dotObj = dotTrans != null ? dotTrans.gameObject : new GameObject("Dot", typeof(RectTransform), typeof(Image));
            dotObj.transform.SetParent(rootObj.transform, false);
            RectTransform dotRt = dotObj.GetComponent<RectTransform>();
            dotRt.anchorMin = new Vector2(0f, 0.5f);
            dotRt.anchorMax = new Vector2(0f, 0.5f);
            dotRt.pivot = new Vector2(0.5f, 0.5f);
            dotRt.anchoredPosition = new Vector2(18f, 0f);
            dotRt.sizeDelta = new Vector2(10f, 10f);
            bannerAccentDot = dotObj.GetComponent<Image>();
            bannerAccentDot.sprite = KaplaoUiSprites.Rect(0);
            bannerAccentDot.color = ColorUsual;
            bannerAccentDot.raycastTarget = false;

            Transform textTrans = rootObj.transform.Find("Text");
            GameObject textObj = textTrans != null ? textTrans.gameObject : new GameObject("Text", typeof(RectTransform), typeof(TextMeshProUGUI));
            textObj.transform.SetParent(rootObj.transform, false);
            RectTransform textRt = textObj.GetComponent<RectTransform>();
            textRt.anchorMin = Vector2.zero;
            textRt.anchorMax = Vector2.one;
            textRt.offsetMin = new Vector2(34f, 0f);
            textRt.offsetMax = new Vector2(-14f, 0f);

            bannerText = textObj.GetComponent<TextMeshProUGUI>();
            bannerText.alignment = TextAlignmentOptions.MidlineLeft;
            bannerText.fontSize = 14f;
            bannerText.fontStyle = FontStyles.Bold;
            bannerText.color = KaplaoUiTheme.TokenTextPrimary;
            bannerText.raycastTarget = false;
        }
    }
}
