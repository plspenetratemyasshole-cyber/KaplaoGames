using System.Collections;
using TMPro;
using UnityEngine;
using UnityEngine.UI;
using KaplaoGames.UI.Theme;

namespace KaplaoGames.UI.Animation
{
    public enum ToastType
    {
        Info,
        Success,
        Warning,
        Error
    }

    /// <summary>
    /// Global Neo-Brutalist toast notification banner (DESIGN.md 7.6).
    /// Sharp 2px rectangle, 2px solid #000000 border, 4px -4px hard shadow, semantic fill.
    /// </summary>
    [DisallowMultipleComponent]
    [AddComponentMenu("Kaplao/UI/Toast")]
    public class KaplaoUiToast : MonoBehaviour
    {
        static KaplaoUiToast instance;

        [SerializeField] RectTransform container;
        [SerializeField] Image background;
        [SerializeField] Image border;
        [SerializeField] TextMeshProUGUI messageLabel;
        [SerializeField] CanvasGroup canvasGroup;

        Coroutine activeRoutine;

        public static void Show(string message, ToastType type = ToastType.Info, float duration = 2.2f)
        {
            if (string.IsNullOrWhiteSpace(message))
                return;

            EnsureInstance();
            if (instance != null)
                instance.Display(message, type, duration);
        }

        public static void ShowSuccess(string message) => Show(message, ToastType.Success, 2.2f);
        public static void ShowWarning(string message) => Show(message, ToastType.Warning, 2.8f);
        public static void ShowError(string message) => Show(message, ToastType.Error, 3.2f);

        static void EnsureInstance()
        {
            if (instance != null)
                return;

            instance = FindFirstObjectByType<KaplaoUiToast>();
            if (instance != null)
                return;

            Canvas canvas = FindFirstObjectByType<Canvas>();
            if (canvas == null)
                return;

            GameObject root = new GameObject("KaplaoUiToastRoot", typeof(RectTransform));
            root.transform.SetParent(canvas.transform, false);
            instance = root.AddComponent<KaplaoUiToast>();
            instance.BuildHierarchy();
        }

        void Awake()
        {
            if (instance == null)
                instance = this;

            if (container == null)
                BuildHierarchy();

            if (background != null)
                background.raycastTarget = false;
            if (canvasGroup != null)
            {
                canvasGroup.blocksRaycasts = false;
                canvasGroup.interactable = false;
            }
        }

        void BuildHierarchy()
        {
            RectTransform rootRect = GetComponent<RectTransform>();
            rootRect.anchorMin = new Vector2(0.5f, 1f);
            rootRect.anchorMax = new Vector2(0.5f, 1f);
            rootRect.pivot = new Vector2(0.5f, 1f);
            rootRect.anchoredPosition = new Vector2(0f, -24f);
            rootRect.sizeDelta = new Vector2(460f, 48f);

            container = rootRect;

            background = gameObject.GetComponent<Image>() ?? gameObject.AddComponent<Image>();
            background.sprite = KaplaoUiSprites.Rect(2);
            background.type = Image.Type.Sliced;
            background.color = KaplaoUiTheme.TokenSurfacePanel;
            background.raycastTarget = false;

            KaplaoUiStyler.EnsureHardShadow(gameObject, new Vector2(4f, -4f), KaplaoUiTheme.TokenInkBorder);
            border = KaplaoUiStyler.EnsureChildBorder(transform, 2, 2, KaplaoUiTheme.TokenInkBorder);

            Transform existingText = transform.Find("MessageText");
            GameObject textObj = existingText != null
                ? existingText.gameObject
                : new GameObject("MessageText", typeof(RectTransform), typeof(TextMeshProUGUI));
            if (existingText == null)
                textObj.transform.SetParent(transform, false);

            RectTransform textRect = textObj.GetComponent<RectTransform>();
            textRect.anchorMin = Vector2.zero;
            textRect.anchorMax = Vector2.one;
            textRect.offsetMin = new Vector2(16f, 0f);
            textRect.offsetMax = new Vector2(-16f, 0f);

            messageLabel = textObj.GetComponent<TextMeshProUGUI>();
            Canvas parentCanvas = GetComponentInParent<Canvas>();
            if (parentCanvas != null)
            {
                TextMeshProUGUI[] tmps = parentCanvas.GetComponentsInChildren<TextMeshProUGUI>(true);
                for (int i = 0; i < tmps.Length; i++)
                {
                    if (tmps[i] != null && tmps[i] != messageLabel && tmps[i].font != null)
                    {
                        messageLabel.font = tmps[i].font;
                        break;
                    }
                }
            }
            messageLabel.fontSize = 14f;
            messageLabel.fontStyle = FontStyles.Bold;
            messageLabel.alignment = TextAlignmentOptions.Center;
            messageLabel.color = KaplaoUiTheme.TokenTextPrimary;
            messageLabel.raycastTarget = false;

            canvasGroup = gameObject.GetComponent<CanvasGroup>() ?? gameObject.AddComponent<CanvasGroup>();
            canvasGroup.alpha = 0f;
            canvasGroup.blocksRaycasts = false;
            canvasGroup.interactable = false;
            gameObject.SetActive(false);
        }

        public void Display(string message, ToastType type, float duration)
        {
            if (activeRoutine != null)
                StopCoroutine(activeRoutine);

            transform.SetAsLastSibling();
            gameObject.SetActive(true);

            Color bgColor;
            Color txtColor;
            switch (type)
            {
                case ToastType.Success:
                    bgColor = KaplaoUiTheme.TokenAccentSuccess;
                    txtColor = KaplaoUiTheme.TokenTextOnAccent;
                    break;
                case ToastType.Warning:
                    bgColor = KaplaoUiTheme.TokenAccentPrimary;
                    txtColor = KaplaoUiTheme.TokenTextOnAccent;
                    break;
                case ToastType.Error:
                    bgColor = KaplaoUiTheme.TokenAccentDanger;
                    txtColor = KaplaoUiTheme.TokenTextPrimary;
                    break;
                default:
                    bgColor = KaplaoUiTheme.TokenSurfacePanel;
                    txtColor = KaplaoUiTheme.TokenTextPrimary;
                    break;
            }

            if (background != null)
            {
                background.sprite = KaplaoUiSprites.Rect(2);
                background.type = Image.Type.Sliced;
                background.color = bgColor;
            }
            if (border != null)
            {
                border.sprite = KaplaoUiSprites.RectBorder(2, 2);
                border.color = KaplaoUiTheme.TokenInkBorder;
            }
            if (messageLabel != null)
            {
                messageLabel.text = message;
                messageLabel.fontSize = 14f;
                messageLabel.fontStyle = FontStyles.Bold;
                messageLabel.color = txtColor;
            }

            activeRoutine = StartCoroutine(ToastRoutine(duration));
        }

        IEnumerator ToastRoutine(float holdSeconds)
        {
            if (container == null || canvasGroup == null)
                yield break;

            LeanTween.cancel(container.gameObject);

            Vector3 restPos = new Vector3(0f, -24f, 0f);
            container.anchoredPosition3D = restPos + new Vector3(0f, 24f, 0f);
            canvasGroup.alpha = 0f;

            LeanTween.move(container, restPos, 0.14f)
                .setIgnoreTimeScale(true)
                .setEase(LeanTweenType.easeOutBack);
            LeanTween.alphaCanvas(canvasGroup, 1f, 0.12f)
                .setIgnoreTimeScale(true);

            yield return new WaitForSecondsRealtime(holdSeconds);

            LeanTween.move(container, restPos + new Vector3(0f, 18f, 0f), 0.12f)
                .setIgnoreTimeScale(true)
                .setEase(LeanTweenType.easeInQuad);
            yield return new WaitForSecondsRealtime(
                LeanTween.alphaCanvas(canvasGroup, 0f, 0.12f).setIgnoreTimeScale(true).time);

            gameObject.SetActive(false);
            activeRoutine = null;
        }
    }
}
