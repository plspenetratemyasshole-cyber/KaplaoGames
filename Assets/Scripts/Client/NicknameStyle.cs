using System;
using KaplaoGames.Shared;
using TMPro;
using UnityEngine;

namespace KaplaoGames.Client
{
    /// <summary>
    /// Tracks per-label cloned outline material and applied style fingerprint so repeated
    /// sync refreshes do not leak materials or scramble TMP atlas bindings.
    /// </summary>
    [DisallowMultipleComponent]
    sealed class NicknameLabelStyleState : MonoBehaviour
    {
        [NonSerialized] public Material ownedClonedMaterial;
        [NonSerialized] public TMP_FontAsset appliedFont;
        [NonSerialized] public bool appliedChangeFont;
        [NonSerialized] public string appliedPresetKey;
        [NonSerialized] public string appliedStyleHash;
        [NonSerialized] public string appliedText;
        [NonSerialized] public bool hasApplied;

        public void ReleaseOwnedMaterial()
        {
            if (ownedClonedMaterial == null)
                return;

            if (Application.isPlaying)
                Destroy(ownedClonedMaterial);
            else
                DestroyImmediate(ownedClonedMaterial);

            ownedClonedMaterial = null;
        }

        void OnDestroy()
        {
            ReleaseOwnedMaterial();
        }
    }

    /// <summary>
    /// Applies nickname font (from Unity registry) and Easy Text Effects (from website preset).
    /// </summary>
    public static class NicknameStyle
    {
        public static void Apply(TextMeshProUGUI label, string accountEmail, string nicknamePreset = "none")
        {
            Apply(label, accountEmail, nicknamePreset, changeFont: true);
        }

        public static void ApplyShimmerOnly(TextMeshProUGUI label, string accountEmail, string nicknamePreset = "none")
        {
            Apply(label, accountEmail, nicknamePreset, changeFont: false);
        }

        public static void Apply(
            TextMeshProUGUI label,
            string accountEmail,
            string nicknamePreset,
            bool changeFont)
        {
            if (label == null)
                return;

            EnsureWorldSpaceCanvasForLabel(label);

            // Keep catalog warm so other players' presets resolve.
            KaplaoNicknamePresetCatalog.RequestRefresh();

            KaplaoNicknameFontRegistry fonts = KaplaoNicknameFontRegistry.Load();
            bool hasStyle = KaplaoNicknamePresetCatalog.TryGetStyle(nicknamePreset, out KaplaoNicknameStyleDto style);
            TMP_FontAsset targetFont = changeFont
                ? ResolveTargetFont(fonts, hasStyle, style, label.font)
                : label.font;

            string normalizedPreset = string.IsNullOrWhiteSpace(nicknamePreset)
                ? "none"
                : nicknamePreset.Trim().ToLowerInvariant();
            string styleHash = hasStyle
                ? KaplaoNicknameEasyEffectsApplier.ComputeStyleFingerprint(style)
                : "none";
            string currentText = label.text ?? string.Empty;

            NicknameLabelStyleState state = GetOrCreateState(label);
            if (state.hasApplied &&
                state.appliedChangeFont == changeFont &&
                state.appliedFont == targetFont &&
                string.Equals(state.appliedPresetKey, normalizedPreset, StringComparison.Ordinal) &&
                string.Equals(state.appliedStyleHash, styleHash, StringComparison.Ordinal) &&
                HasConsistentAtlasMaterial(label, targetFont))
            {
                if (!string.Equals(state.appliedText, currentText, StringComparison.Ordinal))
                {
                    state.appliedText = currentText;
                    KaplaoNicknameEasyEffectsApplier existingApplier = label.GetComponent<KaplaoNicknameEasyEffectsApplier>();
                    if (hasStyle && existingApplier != null)
                        existingApplier.ForceRefreshEffect();
                    else
                        label.ForceMeshUpdate(ignoreActiveState: true, forceTextReparsing: true);
                }

                return;
            }

            if (changeFont)
                AssignFont(label, targetFont);

            // Remove legacy shimmer if present.
            PrivilegedNicknameShimmer legacy = label.GetComponent<PrivilegedNicknameShimmer>();
            if (legacy != null)
            {
                legacy.Deactivate();
                if (Application.isPlaying)
                    UnityEngine.Object.Destroy(legacy);
                else
                    UnityEngine.Object.DestroyImmediate(legacy);
            }

            KaplaoNicknameEasyEffectsApplier applier = label.GetComponent<KaplaoNicknameEasyEffectsApplier>();
            if (hasStyle)
            {
                if (applier == null)
                    applier = label.gameObject.AddComponent<KaplaoNicknameEasyEffectsApplier>();
                applier.Apply(style);
            }
            else
            {
                if (applier != null)
                    applier.Clear();

                label.enableVertexGradient = false;
                if (changeFont)
                    label.color = fonts != null ? fonts.FallbackColor : Color.white;
                ClearOutline(label);
                label.ForceMeshUpdate(ignoreActiveState: true, forceTextReparsing: true);
            }

            state.appliedFont = targetFont;
            state.appliedChangeFont = changeFont;
            state.appliedPresetKey = normalizedPreset;
            state.appliedStyleHash = styleHash;
            state.appliedText = currentText;
            state.hasApplied = true;
        }

        public static void AssignFont(TextMeshProUGUI label, TMP_FontAsset font)
        {
            if (label == null || font == null)
                return;

            NicknameLabelStyleState state = label.GetComponent<NicknameLabelStyleState>();
            if (state != null)
            {
                state.ReleaseOwnedMaterial();
                state.hasApplied = false;
            }

            // Reset fontSharedMaterial to targetFont.material before/after changing label.font
            // so glyph UVs never sample a stale font atlas or orphaned TMP m_fontMaterial.
            if (font.material != null)
                label.fontSharedMaterial = font.material;

            label.font = font;

            if (font.material != null)
                label.fontSharedMaterial = font.material;

            label.enableVertexGradient = false;
            label.extraPadding = true;
            label.UpdateMeshPadding();
            label.SetMaterialDirty();
            label.SetVerticesDirty();
            label.ForceMeshUpdate(ignoreActiveState: true, forceTextReparsing: true);
        }

        /// <summary>
        /// Native TMP SDF outline from admin preset. Clones fontSharedMaterial explicitly so
        /// shared font assets stay untouched and TMP's internal m_fontMaterial is never invoked.
        /// </summary>
        public static void ApplyOutline(TextMeshProUGUI label, string outlineHex, float outlineWidth)
        {
            if (label == null)
                return;

            float width = Mathf.Clamp01(outlineWidth);
            if (width <= 0.0001f)
            {
                ClearOutline(label);
                return;
            }

            Material baseMaterial = GetBaseFontMaterial(label);
            if (baseMaterial == null)
                return;

            // Bitmap/custom shaders without SDF outline properties must stay on their base material.
            if (!baseMaterial.HasProperty(ShaderUtilities.ID_OutlineWidth) ||
                !baseMaterial.HasProperty(ShaderUtilities.ID_OutlineColor))
            {
                ClearOutline(label);
                return;
            }

            Color outlineColor = Color.black;
            if (!string.IsNullOrWhiteSpace(outlineHex))
                KaplaoNicknameEasyEffectsApplier.TryParseHex(outlineHex, out outlineColor);

            NicknameLabelStyleState state = GetOrCreateState(label);
            state.ReleaseOwnedMaterial();
            label.fontSharedMaterial = baseMaterial;

            Material instance = new Material(baseMaterial)
            {
                name = baseMaterial.name + " (Nickname Outline)",
                hideFlags = HideFlags.DontSave
            };

            instance.EnableKeyword(ShaderUtilities.Keyword_Outline);
            instance.SetColor(ShaderUtilities.ID_OutlineColor, outlineColor);
            instance.SetFloat(ShaderUtilities.ID_OutlineWidth, width);
            if (instance.HasProperty(ShaderUtilities.ID_FaceDilate))
                instance.SetFloat(ShaderUtilities.ID_FaceDilate, baseMaterial.GetFloat(ShaderUtilities.ID_FaceDilate));

            state.ownedClonedMaterial = instance;

            label.extraPadding = true;
            label.fontSharedMaterial = instance;
            label.UpdateMeshPadding();
            label.SetMaterialDirty();
            label.ForceMeshUpdate(ignoreActiveState: true);
        }

        public static void ApplyOutline(TextMeshProUGUI label, KaplaoNicknameStyleDto style)
        {
            if (style == null)
            {
                ClearOutline(label);
                return;
            }

            ApplyOutline(label, style.OutlineColor, style.OutlineWidth);
        }

        public static void ClearOutline(TextMeshProUGUI label)
        {
            if (label == null)
                return;

            NicknameLabelStyleState state = label.GetComponent<NicknameLabelStyleState>();
            if (state != null)
                state.ReleaseOwnedMaterial();

            Material baseMaterial = GetBaseFontMaterial(label);
            if (baseMaterial != null && label.fontSharedMaterial != baseMaterial)
                label.fontSharedMaterial = baseMaterial;

            label.UpdateMeshPadding();
            label.SetMaterialDirty();
            label.ForceMeshUpdate(ignoreActiveState: true);
        }

        public static void EnsureWorldSpaceTmpCanvas(Canvas canvas)
        {
            if (canvas == null)
                return;

            canvas.additionalShaderChannels |=
                AdditionalCanvasShaderChannels.TexCoord1 |
                AdditionalCanvasShaderChannels.Normal |
                AdditionalCanvasShaderChannels.Tangent;
        }

        static void EnsureWorldSpaceCanvasForLabel(TextMeshProUGUI label)
        {
            Canvas canvas = label.canvas != null ? label.canvas : label.GetComponentInParent<Canvas>();
            if (canvas != null && canvas.renderMode == RenderMode.WorldSpace)
                EnsureWorldSpaceTmpCanvas(canvas);
        }

        static TMP_FontAsset ResolveTargetFont(
            KaplaoNicknameFontRegistry fonts,
            bool hasStyle,
            KaplaoNicknameStyleDto style,
            TMP_FontAsset currentFont)
        {
            TMP_FontAsset font = null;
            if (hasStyle && fonts != null)
                font = fonts.ResolveFont(style.FontName);
            else if (fonts != null)
                font = fonts.ResolveFont(null);
            else
                font = TMP_Settings.defaultFontAsset;

            return font != null ? font : currentFont;
        }

        static Material GetBaseFontMaterial(TextMeshProUGUI label)
        {
            if (label.font != null && label.font.material != null)
                return label.font.material;

            return label.fontSharedMaterial;
        }

        static bool HasConsistentAtlasMaterial(TextMeshProUGUI label, TMP_FontAsset expectedFont)
        {
            Material shared = label.fontSharedMaterial;
            if (shared == null)
                return false;

            if (expectedFont == null)
                return true;

            if (label.font != expectedFont)
                return false;

            if (expectedFont.atlasTexture == null || !shared.HasProperty(ShaderUtilities.ID_MainTex))
                return shared == expectedFont.material;

            Texture mainTex = shared.GetTexture(ShaderUtilities.ID_MainTex);
            return mainTex != null && mainTex.GetInstanceID() == expectedFont.atlasTexture.GetInstanceID();
        }

        static NicknameLabelStyleState GetOrCreateState(TextMeshProUGUI label)
        {
            NicknameLabelStyleState state = label.GetComponent<NicknameLabelStyleState>();
            if (state == null)
                state = label.gameObject.AddComponent<NicknameLabelStyleState>();
            return state;
        }
    }
}
