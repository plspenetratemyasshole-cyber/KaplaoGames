using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;
using KaplaoGames.UI.Theme;

namespace KaplaoGames.UI.Animation
{
    /// <summary>
    /// Crisp Neo-Brutalist border focus effect for input fields (#3A3A44 -> #FFE600 on focus).
    /// </summary>
    [DisallowMultipleComponent]
    [AddComponentMenu("Kaplao/UI/Input Focus Effect")]
    public class KaplaoUiInputFocusEffect : MonoBehaviour,
        ISelectHandler,
        IDeselectHandler,
        IPointerEnterHandler,
        IPointerExitHandler
    {
        [SerializeField] Graphic borderGraphic;
        [SerializeField] Color normalColor = new Color(0x3A / 255f, 0x3A / 255f, 0x44 / 255f, 1f);
        [SerializeField] Color hoverColor = new Color(0x9E / 255f, 0x9E / 255f, 0xA8 / 255f, 1f);
        [SerializeField] Color focusColor = new Color(0xFF / 255f, 0xE6 / 255f, 0x00 / 255f, 1f);
        [SerializeField] float duration = 0.12f;

        bool isFocused;
        bool isHovered;

        public void SetBorderGraphic(Graphic graphic)
        {
            borderGraphic = graphic;
        }

        void Awake()
        {
            normalColor = KaplaoUiTheme.TokenInputBorder;
            hoverColor = KaplaoUiTheme.TokenTextMuted;
            focusColor = KaplaoUiTheme.TokenAccentPrimary;

            if (borderGraphic == null)
            {
                Transform b = transform.Find("UI_Border");
                if (b != null) borderGraphic = b.GetComponent<Graphic>();
            }
        }

        void OnEnable()
        {
            isFocused = false;
            isHovered = false;
            if (borderGraphic != null)
                borderGraphic.color = normalColor;
        }

        void OnDisable()
        {
            if (borderGraphic != null)
            {
                LeanTween.cancel(borderGraphic.gameObject);
                borderGraphic.color = normalColor;
            }
        }

        public void OnSelect(BaseEventData eventData)
        {
            isFocused = true;
            ApplyTargetColor(focusColor);
        }

        public void OnDeselect(BaseEventData eventData)
        {
            isFocused = false;
            ApplyTargetColor(isHovered ? hoverColor : normalColor);
        }

        public void OnPointerEnter(PointerEventData eventData)
        {
            isHovered = true;
            if (!isFocused)
                ApplyTargetColor(hoverColor);
        }

        public void OnPointerExit(PointerEventData eventData)
        {
            isHovered = false;
            if (!isFocused)
                ApplyTargetColor(normalColor);
        }

        void ApplyTargetColor(Color target)
        {
            if (borderGraphic == null)
                return;

            if (gameObject.activeInHierarchy && Application.isPlaying)
            {
                LeanTween.cancel(borderGraphic.gameObject);
                Color start = borderGraphic.color;
                LeanTween.value(borderGraphic.gameObject, start, target, duration)
                    .setIgnoreTimeScale(true)
                    .setEase(LeanTweenType.easeOutQuad)
                    .setOnUpdate((Color c) =>
                    {
                        if (borderGraphic != null)
                            borderGraphic.color = c;
                    });
            }
            else
            {
                borderGraphic.color = target;
            }
        }
    }
}
