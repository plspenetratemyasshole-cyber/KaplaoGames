using TMPro;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;
using KaplaoGames.UI.Theme;

namespace KaplaoGames.UI
{
    /// <summary>
    /// Arcade Neo-Brutalist tactile button feedback following DESIGN.md.
    /// Snappy hover lift (-1px, +1px) and physical press displacement (+3px, -3px)
    /// into a solid zero-blur black offset Shadow.
    /// </summary>
    [DisallowMultipleComponent]
    [AddComponentMenu("Kaplao/UI/Button Lean Scale")]
    public class UiButtonLeanScale : MonoBehaviour,
        IPointerEnterHandler,
        IPointerExitHandler,
        IPointerDownHandler,
        IPointerUpHandler,
        IPointerClickHandler
    {
        [Header("Tactile Settings")]
        [SerializeField] RectTransform target;
        [SerializeField] float hoverScale = 1.02f;
        [SerializeField] float pressScale = 0.97f;
        [SerializeField] float responseSpeed = 30f;
        [SerializeField] bool enablePressDisplacement = true;
        [SerializeField] Vector2 hoverOffset = new Vector2(-1f, 1f);
        [SerializeField] Vector2 pressOffset = new Vector2(3f, -3f);

        [Header("Graphics")]
        [SerializeField] Graphic targetGraphic;
        [SerializeField] Graphic borderGraphic;
        [SerializeField] Shadow hardShadow;

        [Header("Serialized Color & Label State")]
        [SerializeField] Color baseBgColor = Color.white;
        [SerializeField] Color hoverBgColor = Color.white;
        [SerializeField] Color pressBgColor = Color.white;
        [SerializeField] bool hasExplicitVariantColors;
        [SerializeField] Color baseBorderColor = Color.clear;
        [SerializeField] Vector2 baseShadowDist = new Vector2(4f, -4f);
        [SerializeField] bool shadowOriginallyEnabled = true;
        [SerializeField] TextMeshProUGUI managedLabel;
        [SerializeField] Color baseLabelColor = Color.white;
        [SerializeField] bool hasManagedLabel;

        Selectable selectable;
        Vector3 baseScale = Vector3.one;
        Vector2 baseAnchoredPos;
        Vector2 appliedOffset;
        Vector2 targetOffset;
        bool hasBaseAnchoredPos;

        Vector2 currentShadowDist = new Vector2(4f, -4f);
        Vector2 targetShadowDist = new Vector2(4f, -4f);
        bool hasShadow;

        Color currentBgColor = Color.white;
        Color targetBgColor = Color.white;
        Color currentBorderColor = Color.clear;
        Color targetBorderColor = Color.clear;

        float currentScale = 1f;
        float targetScale = 1f;

        bool pointerInside;
        bool isPressed;
        bool hasBorder;
        bool hasBg;
        bool initialized;
        bool isCardRow;

        void Awake()
        {
            Initialize();
        }

        public void Initialize()
        {
            if (initialized) return;

            if (target == null || target != transform as RectTransform)
                target = transform as RectTransform;

            if (target != null)
            {
                baseScale = target.localScale;
                baseAnchoredPos = target.anchoredPosition;
                hasBaseAnchoredPos = true;
            }

            selectable = GetComponent<Selectable>();
            if (selectable is Button btn)
                btn.transition = Selectable.Transition.None;

            if (targetGraphic == null)
            {
                if (selectable != null && selectable.targetGraphic != null)
                    targetGraphic = selectable.targetGraphic;
                else
                    targetGraphic = GetComponent<Image>();
            }

            if (targetGraphic != null)
            {
                if (!hasExplicitVariantColors)
                {
                    baseBgColor = targetGraphic.color;
                    hoverBgColor = ComputeDefaultHoverColor(baseBgColor);
                    pressBgColor = ComputeDefaultPressColor(baseBgColor);
                }
                else
                {
                    baseBgColor = targetGraphic.color;
                }
                currentBgColor = baseBgColor;
                targetBgColor = baseBgColor;
                hasBg = true;
            }

            if (borderGraphic == null)
            {
                Transform b = transform.Find("UI_Border");
                if (b != null) borderGraphic = b.GetComponent<Graphic>();
            }

            if (borderGraphic != null)
            {
                baseBorderColor = borderGraphic.color;
                currentBorderColor = baseBorderColor;
                targetBorderColor = baseBorderColor;
                hasBorder = true;
            }

            if (hardShadow == null)
                hardShadow = GetComponent<Shadow>();

            if (hardShadow != null && hardShadow.gameObject == gameObject)
            {
                baseShadowDist = hardShadow.effectDistance;
                currentShadowDist = baseShadowDist;
                targetShadowDist = baseShadowDist;
                if (!hasExplicitVariantColors)
                    shadowOriginallyEnabled = hardShadow.enabled;
                hasShadow = true;
            }

            KaplaoUiStyledElement styled = GetComponent<KaplaoUiStyledElement>();
            isCardRow = styled != null && styled.ElementType == StyledElementType.Card;
            bool inLayoutGroup = transform.parent != null && transform.parent.GetComponent<LayoutGroup>() != null;
            if (isCardRow || inLayoutGroup || selectable == null || GetComponent("RobloxStyleRect") != null || GetComponentInParent<Slider>() != null)
                enablePressDisplacement = false;

            if (hoverScale <= 1.0005f) hoverScale = 1.02f;
            if (pressScale >= 0.9995f) pressScale = 0.97f;

            initialized = true;
        }

        void OnEnable()
        {
            Initialize();
            ResetVisualStateImmediate();
        }

        void OnDisable()
        {
            ResetVisualStateImmediate();
        }

        void ResetVisualStateImmediate()
        {
            pointerInside = false;
            isPressed = false;
            targetScale = 1f;
            currentScale = 1f;

            if (target != null)
            {
                target.localScale = baseScale;
                if (enablePressDisplacement && hasBaseAnchoredPos && appliedOffset.sqrMagnitude > 0.0001f)
                {
                    target.anchoredPosition -= appliedOffset;
                }
                if (target != null)
                    baseAnchoredPos = target.anchoredPosition;
            }

            appliedOffset = Vector2.zero;
            targetOffset = Vector2.zero;

            if (hasBg && targetGraphic != null)
            {
                currentBgColor = baseBgColor;
                targetBgColor = baseBgColor;
                targetGraphic.color = baseBgColor;
            }

            if (hasBorder && borderGraphic != null)
            {
                currentBorderColor = baseBorderColor;
                targetBorderColor = baseBorderColor;
                borderGraphic.color = baseBorderColor;
            }

            if (hasShadow && hardShadow != null)
            {
                hardShadow.enabled = shadowOriginallyEnabled && (selectable == null || selectable.interactable);
                currentShadowDist = baseShadowDist;
                targetShadowDist = baseShadowDist;
                hardShadow.effectDistance = baseShadowDist;
            }
        }

        static Color ComputeDefaultHoverColor(Color bg)
        {
            if (bg.a <= 0.02f)
                return new Color(KaplaoUiTheme.TokenSurfaceRaised.r, KaplaoUiTheme.TokenSurfaceRaised.g, KaplaoUiTheme.TokenSurfaceRaised.b, 0.9f);
            Color lifted = Color.Lerp(bg, Color.white, 0.16f);
            lifted.a = bg.a;
            return lifted;
        }

        static Color ComputeDefaultPressColor(Color bg)
        {
            if (bg.a <= 0.02f)
                return new Color(KaplaoUiTheme.TokenSurfacePanel.r, KaplaoUiTheme.TokenSurfacePanel.g, KaplaoUiTheme.TokenSurfacePanel.b, 0.95f);
            Color pressed = Color.Lerp(bg, Color.black, 0.14f);
            pressed.a = bg.a;
            return pressed;
        }

        public void SetBaseColors(Color bg, Color border)
        {
            Initialize();
            hasExplicitVariantColors = false;
            baseBgColor = bg;
            baseBorderColor = border;
            hoverBgColor = ComputeDefaultHoverColor(bg);
            pressBgColor = ComputeDefaultPressColor(bg);
            if (hasBg && targetGraphic != null && !pointerInside && !isPressed)
            {
                currentBgColor = bg;
                targetGraphic.color = bg;
            }

            RefreshTargetState();
        }

        public void SetButtonColors(Color normalBg, Color hoverBg, Color pressBg, Color border)
        {
            Initialize();
            hasExplicitVariantColors = true;
            baseBgColor = normalBg;
            hoverBgColor = hoverBg;
            pressBgColor = pressBg;
            baseBorderColor = border;
            if (hasBg && targetGraphic != null && !pointerInside && !isPressed)
            {
                currentBgColor = normalBg;
                targetGraphic.color = normalBg;
            }
            RefreshTargetState();
        }

        public void SetScale(float hover, float press)
        {
            hoverScale = hover;
            pressScale = press;
        }

        public void SetPressDisplacement(bool enabled)
        {
            bool inLayoutGroup = transform.parent != null && transform.parent.GetComponent<LayoutGroup>() != null;
            if (isCardRow || inLayoutGroup || GetComponent("RobloxStyleRect") != null || GetComponentInParent<Slider>() != null)
                enablePressDisplacement = false;
            else
                enablePressDisplacement = enabled;
        }

        public void SetShadow(Shadow shadow, Vector2 idleDistance, bool enabled = true)
        {
            Initialize();
            hardShadow = shadow;
            hasShadow = shadow != null && shadow.gameObject == gameObject;
            shadowOriginallyEnabled = enabled && hasShadow;
            baseShadowDist = idleDistance;
            currentShadowDist = idleDistance;
            targetShadowDist = idleDistance;
            if (hasShadow)
            {
                hardShadow.enabled = shadowOriginallyEnabled && (selectable == null || selectable.interactable);
                hardShadow.effectDistance = idleDistance;
            }
        }

        public void SetManagedLabel(TextMeshProUGUI label, Color activeColor)
        {
            managedLabel = label;
            baseLabelColor = activeColor;
            hasManagedLabel = label != null;
            if (hasManagedLabel)
            {
                bool interactable = selectable == null || selectable.interactable;
                managedLabel.color = interactable ? baseLabelColor : KaplaoUiTheme.TokenTextDisabled;
            }
        }

        public void SetBorderGraphic(Graphic border)
        {
            borderGraphic = border;
            if (borderGraphic != null)
            {
                baseBorderColor = borderGraphic.color;
                currentBorderColor = baseBorderColor;
                targetBorderColor = baseBorderColor;
                hasBorder = true;
            }
        }

        void RefreshTargetState()
        {
            if (selectable != null && !selectable.interactable)
            {
                ApplyDisabledTargets();
                return;
            }

            if (isPressed)
                ComputePressTargets();
            else if (pointerInside)
                ComputeHoverTargets();
            else
                ComputeNormalTargets();
        }

        void Update()
        {
            bool interactable = selectable == null || selectable.interactable;

            if (!interactable)
            {
                ApplyDisabledTargets();
            }
            else if (hasShadow && hardShadow != null && hardShadow.enabled != shadowOriginallyEnabled)
            {
                hardShadow.enabled = shadowOriginallyEnabled;
                RefreshTargetState();
            }

            if (hasManagedLabel && managedLabel != null)
            {
                Color expectedLabel = interactable ? baseLabelColor : KaplaoUiTheme.TokenTextDisabled;
                if (managedLabel.color != expectedLabel)
                    managedLabel.color = expectedLabel;
            }

            float dt = Time.unscaledDeltaTime;
            if (dt <= 0f) return;

            float t = 1f - Mathf.Exp(-responseSpeed * dt);

            if (Mathf.Abs(hoverScale - 1f) > 0.0005f || Mathf.Abs(pressScale - 1f) > 0.0005f || Mathf.Abs(currentScale - 1f) > 0.0005f)
            {
                currentScale = Mathf.Lerp(currentScale, targetScale, t);
                if (target != null)
                    target.localScale = baseScale * currentScale;
            }

            if (enablePressDisplacement && target != null)
            {
                // Detect if a LayoutGroup moved the button externally and rebase cleanly.
                Vector2 expectedPos = baseAnchoredPos + appliedOffset;
                if (hasBaseAnchoredPos && (target.anchoredPosition - expectedPos).sqrMagnitude > 0.25f)
                {
                    baseAnchoredPos = target.anchoredPosition;
                    appliedOffset = Vector2.zero;
                }
                else if (!hasBaseAnchoredPos)
                {
                    baseAnchoredPos = target.anchoredPosition;
                    hasBaseAnchoredPos = true;
                }

                appliedOffset = Vector2.Lerp(appliedOffset, targetOffset, t);
                if ((appliedOffset - targetOffset).sqrMagnitude < 0.0025f)
                    appliedOffset = targetOffset;

                target.anchoredPosition = baseAnchoredPos + appliedOffset;
            }

            if (hasShadow && hardShadow != null && hardShadow.enabled)
            {
                currentShadowDist = Vector2.Lerp(currentShadowDist, targetShadowDist, t);
                if ((currentShadowDist - targetShadowDist).sqrMagnitude < 0.0025f)
                    currentShadowDist = targetShadowDist;
                hardShadow.effectDistance = currentShadowDist;
            }

            if (hasBg && targetGraphic != null)
            {
                currentBgColor = Color.Lerp(currentBgColor, targetBgColor, t);
                targetGraphic.color = currentBgColor;
            }

            if (hasBorder && borderGraphic != null)
            {
                currentBorderColor = Color.Lerp(currentBorderColor, targetBorderColor, t);
                borderGraphic.color = currentBorderColor;
            }
        }

        public void OnPointerEnter(PointerEventData eventData)
        {
            if (selectable != null && !selectable.interactable)
                return;

            pointerInside = true;
            if (!isPressed)
                ComputeHoverTargets();
        }

        public void OnPointerExit(PointerEventData eventData)
        {
            pointerInside = false;
            if (!isPressed)
                ComputeNormalTargets();
        }

        public void OnPointerDown(PointerEventData eventData)
        {
            if (selectable != null && !selectable.interactable)
                return;

            isPressed = true;
            ComputePressTargets();
        }

        public void OnPointerUp(PointerEventData eventData)
        {
            isPressed = false;
            if (selectable != null && !selectable.interactable)
            {
                ApplyDisabledTargets();
                return;
            }

            if (pointerInside)
                ComputeHoverTargets();
            else
                ComputeNormalTargets();
        }

        public void OnPointerClick(PointerEventData eventData)
        {
        }

        void ApplyDisabledTargets()
        {
            targetScale = 1f;
            targetOffset = Vector2.zero;
            if (hasShadow && hardShadow != null)
                hardShadow.enabled = false;

            if (baseBorderColor == Color.clear)
            {
                targetBgColor = new Color(baseBgColor.r, baseBgColor.g, baseBgColor.b, baseBgColor.a * 0.45f);
                targetBorderColor = Color.clear;
            }
            else
            {
                targetBgColor = KaplaoUiTheme.TokenGhostBg;
                targetBorderColor = KaplaoUiTheme.TokenInkDivider;
            }
        }

        void ComputeHoverTargets()
        {
            targetScale = hoverScale;
            targetOffset = enablePressDisplacement ? hoverOffset : Vector2.zero;
            if (hasShadow && hardShadow != null)
            {
                hardShadow.enabled = shadowOriginallyEnabled;
                targetShadowDist = baseShadowDist + new Vector2(-hoverOffset.x, -hoverOffset.y);
            }
            targetBgColor = hoverBgColor;
            targetBorderColor = baseBorderColor;
        }

        void ComputePressTargets()
        {
            targetScale = pressScale;
            targetOffset = enablePressDisplacement ? pressOffset : Vector2.zero;
            if (hasShadow && hardShadow != null)
            {
                hardShadow.enabled = shadowOriginallyEnabled;
                targetShadowDist = new Vector2(
                    Mathf.Max(0f, baseShadowDist.x - pressOffset.x),
                    Mathf.Min(0f, baseShadowDist.y - pressOffset.y));
            }
            targetBgColor = pressBgColor;
            targetBorderColor = baseBorderColor;
        }

        void ComputeNormalTargets()
        {
            targetScale = 1f;
            targetOffset = Vector2.zero;
            if (hasShadow && hardShadow != null)
            {
                hardShadow.enabled = shadowOriginallyEnabled;
                targetShadowDist = baseShadowDist;
            }
            targetBgColor = baseBgColor;
            targetBorderColor = baseBorderColor;
        }
    }
}
