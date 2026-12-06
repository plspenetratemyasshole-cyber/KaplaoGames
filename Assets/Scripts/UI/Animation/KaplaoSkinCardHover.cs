using TMPro;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;
using KaplaoGames.UI.Theme;

namespace KaplaoGames.UI.Animation
{
    /// <summary>
    /// Tactile hover card and #FFE600 active highlight for Runner Skin cards and Random toggle in SettingsPanel.
    /// </summary>
    [DisallowMultipleComponent]
    [RequireComponent(typeof(Toggle))]
    [AddComponentMenu("Kaplao/UI/Skin Card Hover")]
    public class KaplaoSkinCardHover : MonoBehaviour, IPointerEnterHandler, IPointerExitHandler
    {
        [SerializeField] float hoverScale = 1.04f;
        [SerializeField] float responseSpeed = 28f;

        Toggle toggle;
        Image bgImage;
        Image borderImage;
        TextMeshProUGUI randomLabel;
        bool isRandomToggle;
        float currentScale = 1f;
        float targetScale = 1f;
        bool isHovered;

        static readonly Color SelectedBorderColor = KaplaoUiTheme.TokenAccentPrimary; // #FFE600
        static readonly Color UnselectedBorderColor = KaplaoUiTheme.TokenInkDivider;  // #2E2E36

        void Awake()
        {
            toggle = GetComponent<Toggle>();
            EnsureBorder();
        }

        void OnEnable()
        {
            if (toggle == null)
                toggle = GetComponent<Toggle>();

            EnsureBorder();

            if (toggle != null)
            {
                toggle.onValueChanged.RemoveListener(OnToggleChanged);
                toggle.onValueChanged.AddListener(OnToggleChanged);
                UpdateBorderState(toggle.isOn);
            }
        }

        void OnDisable()
        {
            if (toggle != null)
                toggle.onValueChanged.RemoveListener(OnToggleChanged);

            targetScale = 1f;
            currentScale = 1f;
            transform.localScale = Vector3.one;
        }

        public void EnsureBorder()
        {
            isRandomToggle = name.Contains("Random") || name.Contains("Rnd");
            if (TryGetComponent(out Image bgImg))
            {
                bgImage = bgImg;
                bgImg.sprite = KaplaoUiSprites.Rect(2);
                bgImg.type = Image.Type.Sliced;
                bgImg.pixelsPerUnitMultiplier = 1f;
                bgImg.color = isRandomToggle ? KaplaoUiTheme.TokenSurfaceRaised : KaplaoUiTheme.TokenBgVoid;
            }

            if (isRandomToggle)
                randomLabel = GetComponentInChildren<TextMeshProUGUI>(true);

            Transform checkmark = transform.Find("Checkmark");
            if (checkmark != null && checkmark.TryGetComponent(out Image chkImg))
            {
                chkImg.sprite = KaplaoUiSprites.Rect(2);
                chkImg.type = Image.Type.Sliced;
                chkImg.pixelsPerUnitMultiplier = 1f;
                if (isRandomToggle)
                {
                    // Drive Random button state explicitly via bgImage + label color so white-on-yellow never occurs.
                    chkImg.color = Color.clear;
                    chkImg.raycastTarget = false;
                }
                else
                {
                    chkImg.color = new Color(KaplaoUiTheme.TokenAccentPrimary.r, KaplaoUiTheme.TokenAccentPrimary.g, KaplaoUiTheme.TokenAccentPrimary.b, 0.25f);
                }
            }

            Transform btnGlow = transform.Find("UI_BtnGlow");
            if (btnGlow != null)
            {
                if (Application.isPlaying) Destroy(btnGlow.gameObject);
                else DestroyImmediate(btnGlow.gameObject);
            }
            Transform topGlow = transform.Find("UI_TopGlow");
            if (topGlow != null)
            {
                if (Application.isPlaying) Destroy(topGlow.gameObject);
                else DestroyImmediate(topGlow.gameObject);
            }

            Transform preview = transform.Find("Preview");
            if (preview != null && (name.Contains("Random") || name.Contains("Rnd")))
            {
                preview.gameObject.SetActive(false);
            }

            if (borderImage != null)
                return;

            Transform border = transform.Find("UI_Border");
            if (border == null)
            {
                GameObject borderObj = new GameObject("UI_Border", typeof(RectTransform), typeof(Image), typeof(LayoutElement));
                borderObj.transform.SetParent(transform, false);
                border = borderObj.transform;
            }

            RectTransform rect = border.GetComponent<RectTransform>();
            rect.anchorMin = Vector2.zero;
            rect.anchorMax = Vector2.one;
            rect.offsetMin = Vector2.zero;
            rect.offsetMax = Vector2.zero;

            borderImage = border.GetComponent<Image>();
            borderImage.sprite = KaplaoUiSprites.RectBorder(2, 2);
            borderImage.type = Image.Type.Sliced;
            borderImage.pixelsPerUnitMultiplier = 1f;
            borderImage.raycastTarget = false;

            LayoutElement le = border.GetComponent<LayoutElement>();
            if (le != null)
                le.ignoreLayout = true;
        }

        public void OnPointerEnter(PointerEventData eventData)
        {
            isHovered = true;
            targetScale = hoverScale;
        }

        public void OnPointerExit(PointerEventData eventData)
        {
            isHovered = false;
            targetScale = 1f;
        }

        void OnToggleChanged(bool isOn)
        {
            UpdateBorderState(isOn);
        }

        void UpdateBorderState(bool isOn)
        {
            EnsureBorder();
            if (borderImage != null)
            {
                borderImage.color = isOn ? SelectedBorderColor : (isRandomToggle ? KaplaoUiTheme.TokenInkBorder : UnselectedBorderColor);
            }

            if (isRandomToggle)
            {
                if (bgImage != null)
                    bgImage.color = isOn ? KaplaoUiTheme.TokenAccentPrimary : KaplaoUiTheme.TokenSurfaceRaised;
                if (randomLabel != null)
                {
                    randomLabel.color = isOn ? KaplaoUiTheme.TokenTextOnAccent : KaplaoUiTheme.TokenTextPrimary;
                    randomLabel.fontStyle |= FontStyles.Bold;
                }
            }
        }

        void Update()
        {
            float dt = Time.unscaledDeltaTime;
            if (dt <= 0f) return;

            float t = 1f - Mathf.Exp(-responseSpeed * dt);
            currentScale = Mathf.Lerp(currentScale, targetScale, t);
            transform.localScale = Vector3.one * currentScale;
        }
    }
}
