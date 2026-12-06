using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace KaplaoGames.UI
{
    /// <summary>
    /// Shared ON/OFF colors for text toggle buttons (pause Kaplao/Mod/ModerateChat,
    /// create-mode Usual/Create/Code/EditorSettings, selection toolbar, Mode/Panel folders).
    /// Edit via Assets/Resources/KaplaoToggleButtonStyle.
    /// </summary>
    [CreateAssetMenu(fileName = "KaplaoToggleButtonStyle", menuName = "Kaplao/Toggle Button Style")]
    public class KaplaoToggleButtonStyle : ScriptableObject
    {
        public const string ResourcePath = "KaplaoToggleButtonStyle";

        static KaplaoToggleButtonStyle cached;

        [Header("Button background")]
        [SerializeField] Color offColor = new Color(0x2A / 255f, 0x2A / 255f, 0x32 / 255f, 1f);
        [SerializeField] Color onColor = new Color(0x22 / 255f, 0xC5 / 255f, 0x5E / 255f, 1f);

        [Header("Button text (optional)")]
        [SerializeField] Color offTextColor = new Color(0xFA / 255f, 0xF9 / 255f, 0xF6 / 255f, 1f);
        [SerializeField] Color onTextColor = new Color(0x09 / 255f, 0x09 / 255f, 0x0B / 255f, 1f);

        public Color OffColor => offColor;
        public Color OnColor => onColor;
        public Color OffTextColor => offTextColor;
        public Color OnTextColor => onTextColor;

        public static KaplaoToggleButtonStyle Load()
        {
            if (cached != null)
                return cached;

            cached = Resources.Load<KaplaoToggleButtonStyle>(ResourcePath);
            return cached;
        }

        public static void ClearCache()
        {
            cached = null;
        }

        public static void Apply(Button button, bool on)
        {
            if (button == null)
                return;

            KaplaoToggleButtonStyle style = Load();
            Color background = style != null
                ? (on ? style.onColor : style.offColor)
                : (on ? Theme.KaplaoUiTheme.TokenAccentSuccess : Theme.KaplaoUiTheme.TokenAccentSecondary);
            Color textColor = style != null
                ? (on ? style.onTextColor : style.offTextColor)
                : (on ? Theme.KaplaoUiTheme.TokenTextOnAccent : Theme.KaplaoUiTheme.TokenTextPrimary);

            Color borderColor = Theme.KaplaoUiTheme.TokenInkBorder;

            if (button.TryGetComponent(out UiButtonLeanScale scale))
            {
                scale.SetBaseColors(background, borderColor);
                TextMeshProUGUI lbl = button.GetComponentInChildren<TextMeshProUGUI>(true);
                if (lbl != null)
                    scale.SetManagedLabel(lbl, textColor);
            }
            else
            {
                Graphic graphic = button.targetGraphic;
                if (graphic == null)
                    graphic = button.GetComponent<Image>();

                if (graphic != null)
                    graphic.color = background;
            }

            TextMeshProUGUI label = button.GetComponentInChildren<TextMeshProUGUI>(true);
            if (label != null)
            {
                if (label.color != textColor)
                    label.color = textColor;
            }
        }

#if UNITY_EDITOR
        void OnValidate()
        {
            cached = this;
        }
#endif
    }
}
