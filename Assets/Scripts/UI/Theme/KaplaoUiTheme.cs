using System;
using UnityEngine;

namespace KaplaoGames.UI.Theme
{
    public enum KaplaoButtonVariant
    {
        Primary,
        Secondary,
        Success,
        Danger,
        Ghost,
        Icon
    }

    /// <summary>
    /// Arcade Neo-Brutalism UI Theme following DESIGN.md.
    /// High contrast via solid #000000 ink borders, zero-blur hard offset shadows, and flat bold tokens.
    /// </summary>
    [CreateAssetMenu(fileName = "KaplaoUiTheme", menuName = "Kaplao/UI Theme")]
    public class KaplaoUiTheme : ScriptableObject
    {
        public const string ResourcePath = "KaplaoUiTheme";
        static KaplaoUiTheme cached;

        // Exact DESIGN.md Section 3 Tokens
        public static readonly Color TokenBgVoid = Hex(0x11, 0x11, 0x13);              // #111113
        public static readonly Color TokenSurfacePanel = Hex(0x1A, 0x1A, 0x1E);        // #1A1A1E
        public static readonly Color TokenSurfaceRaised = Hex(0x24, 0x24, 0x29);       // #242429
        public static readonly Color TokenSurfacePaper = Hex(0xF4, 0xF1, 0xEA);        // #F4F1EA
        public static readonly Color TokenInkBorder = Color.black;                     // #000000
        public static readonly Color TokenInkDivider = Hex(0x2E, 0x2E, 0x36);          // #2E2E36
        public static readonly Color TokenInputBorder = Hex(0x3A, 0x3A, 0x44);         // #3A3A44

        public static readonly Color TokenTextPrimary = Hex(0xFA, 0xF9, 0xF6);         // #FAF9F6
        public static readonly Color TokenTextMuted = Hex(0x9E, 0x9E, 0xA8);           // #9E9EA8
        public static readonly Color TokenTextDisabled = Hex(0x64, 0x64, 0x6E);        // #64646E
        public static readonly Color TokenTextOnAccent = Hex(0x09, 0x09, 0x0B);        // #09090B

        public static readonly Color TokenAccentPrimary = Hex(0xFF, 0xE6, 0x00);       // #FFE600
        public static readonly Color TokenAccentPrimaryHover = Hex(0xFF, 0xF0, 0x4D);  // #FFF04D
        public static readonly Color TokenAccentDanger = Hex(0xFF, 0x3B, 0x30);        // #FF3B30
        public static readonly Color TokenAccentSuccess = Hex(0x22, 0xC5, 0x5E);       // #22C55E
        public static readonly Color TokenAccentSecondary = Hex(0x2A, 0x2A, 0x32);     // #2A2A32
        public static readonly Color TokenGhostBg = Hex(0x16, 0x16, 0x1A);             // #16161A

        // Section 3.4 Item Rarity Palette
        public static readonly Color RarityCommon = Hex(0xA1, 0xA1, 0xAA);             // #A1A1AA
        public static readonly Color RarityRare = Hex(0x3B, 0x82, 0xF6);               // #3B82F6
        public static readonly Color RarityEpic = Hex(0xD9, 0x46, 0xEF);               // #D946EF
        public static readonly Color RarityLegendary = Hex(0xFF, 0x95, 0x00);          // #FF9500
        public static readonly Color RarityMythic = Hex(0xFF, 0x2D, 0x55);             // #FF2D55

        public KaplaoUiTheme Palette => this;
        public Color PrimaryNeon => AccentPrimary;

        [Header("Surfaces & Backgrounds")]
        public Color BackdropDim = new Color(0x09 / 255f, 0x09 / 255f, 0x0B / 255f, 0.78f);
        public Color SurfacePrimary = TokenSurfacePanel;
        public Color SurfaceCard = TokenSurfacePanel;
        public Color SurfaceCardHover = TokenSurfaceRaised;
        public Color SurfaceCardSelected = TokenSurfaceRaised;
        public Color HeaderSurface = TokenBgVoid;
        public Color InputSurface = TokenBgVoid;
        public Color CodeEditorBackground = TokenBgVoid;
        public Color CodeSidebarBackground = TokenSurfacePanel;
        public Color BgVoid = TokenBgVoid;
        public Color SurfacePaper = TokenSurfacePaper;

        [Header("Borders & Shadows")]
        public Color BorderSubtle = TokenInkDivider;
        public Color BorderFocus = TokenAccentPrimary;
        public Color InputBorder = TokenInputBorder;
        public Color InkBorder = TokenInkBorder;
        public Color SoftShadowColor = TokenInkBorder; // 100% solid #000000, zero blur

        [Header("Typography")]
        public Color TextPrimary = TokenTextPrimary;
        public Color TextSecondary = TokenTextMuted;
        public Color TextMuted = TokenTextMuted;
        public Color TextOnAccent = TokenTextOnAccent;
        public Color TextDisabled = TokenTextDisabled;
        public Color AccentPrimary = TokenAccentPrimary;
        public Color AccentCyan = TokenAccentPrimary;   // Legacy alias mapped to #FFE600
        public Color AccentIndigo = TokenAccentPrimary; // Legacy alias mapped to #FFE600

        [Header("Button - Primary (Arcade Yellow)")]
        public Color ButtonPrimaryNormal = TokenAccentPrimary;
        public Color ButtonPrimaryHover = TokenAccentPrimaryHover;
        public Color ButtonPrimaryPress = new Color(0xE6 / 255f, 0xCF / 255f, 0x00 / 255f, 1f);

        [Header("Button - Success (Arcade Lime)")]
        public Color ButtonSuccessNormal = TokenAccentSuccess;
        public Color ButtonSuccessHover = new Color(0x38 / 255f, 0xD8 / 255f, 0x72 / 255f, 1f);
        public Color ButtonSuccessPress = new Color(0x1A / 255f, 0xA3 / 255f, 0x4D / 255f, 1f);

        [Header("Button - Danger (Arcade Red)")]
        public Color ButtonDangerNormal = TokenAccentDanger;
        public Color ButtonDangerHover = new Color(0xFF / 255f, 0x57 / 255f, 0x4D / 255f, 1f);
        public Color ButtonDangerPress = new Color(0xD9 / 255f, 0x2B / 255f, 0x21 / 255f, 1f);

        [Header("Button - Secondary (Charcoal)")]
        public Color ButtonSecondaryNormal = TokenAccentSecondary;
        public Color ButtonSecondaryHover = new Color(0x35 / 255f, 0x35 / 255f, 0x3F / 255f, 1f);
        public Color ButtonSecondaryPress = new Color(0x1F / 255f, 0x1F / 255f, 0x26 / 255f, 1f);
        public Color ButtonSecondaryBorder = TokenInkBorder;

        public static KaplaoUiTheme Instance
        {
            get
            {
                if (cached != null) return cached;
                cached = Resources.Load<KaplaoUiTheme>(ResourcePath);
                if (cached == null)
                    cached = CreateInstance<KaplaoUiTheme>();
                return cached;
            }
        }

        public static KaplaoUiTheme Current => Instance;

        public (Color normal, Color hover, Color press, Color border) GetButtonColors(KaplaoButtonVariant variant)
        {
            switch (variant)
            {
                case KaplaoButtonVariant.Primary:
                    return (ButtonPrimaryNormal, ButtonPrimaryHover, ButtonPrimaryPress, TokenInkBorder);

                case KaplaoButtonVariant.Success:
                    return (ButtonSuccessNormal, ButtonSuccessHover, ButtonSuccessPress, TokenInkBorder);

                case KaplaoButtonVariant.Danger:
                    return (ButtonDangerNormal, ButtonDangerHover, ButtonDangerPress, TokenInkBorder);

                case KaplaoButtonVariant.Ghost:
                case KaplaoButtonVariant.Icon:
                    return (TokenGhostBg, TokenSurfaceRaised, TokenBgVoid, TokenInkDivider);

                case KaplaoButtonVariant.Secondary:
                default:
                    return (ButtonSecondaryNormal, ButtonSecondaryHover, ButtonSecondaryPress, ButtonSecondaryBorder);
            }
        }

        public Color GetButtonTextColor(KaplaoButtonVariant variant, bool interactable = true)
        {
            if (!interactable)
                return TextDisabled;

            switch (variant)
            {
                case KaplaoButtonVariant.Primary:
                case KaplaoButtonVariant.Success:
                    return TextOnAccent;

                case KaplaoButtonVariant.Ghost:
                case KaplaoButtonVariant.Icon:
                    return TextMuted;

                case KaplaoButtonVariant.Danger:
                case KaplaoButtonVariant.Secondary:
                default:
                    return TextPrimary;
            }
        }

        public static Color GetRarityColor(string rarity)
        {
            switch ((rarity ?? string.Empty).Trim().ToLowerInvariant())
            {
                case "rare":
                    return RarityRare;
                case "epic":
                    return RarityEpic;
                case "legendary":
                    return RarityLegendary;
                case "mythic":
                    return RarityMythic;
                default:
                    return RarityCommon;
            }
        }

        static Color Hex(byte r, byte g, byte b, float a = 1f) => new Color(r / 255f, g / 255f, b / 255f, a);
    }
}
