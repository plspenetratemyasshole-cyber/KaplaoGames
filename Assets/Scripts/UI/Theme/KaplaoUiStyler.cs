using System;
using TMPro;
using UnityEngine;
using UnityEngine.UI;
using KaplaoGames.UI.Animation;

namespace KaplaoGames.UI.Theme
{
    /// <summary>
    /// Universal styling utility for Kaplao Arcade Neo-Brutalist UI (DESIGN.md).
    /// Works both in Editor upgrade tools and dynamically at runtime.
    /// </summary>
    public static class KaplaoUiStyler
    {
        public static bool HasAncestorName(Transform t, string ancestorName)
        {
            Transform cur = t;
            while (cur != null)
            {
                if (cur.name.Equals(ancestorName, StringComparison.OrdinalIgnoreCase) ||
                    cur.name.IndexOf(ancestorName, StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    return true;
                }
                cur = cur.parent;
            }
            return false;
        }

        public static bool IsOldLegacyTextureName(string name)
        {
            if (string.IsNullOrEmpty(name)) return false;
            return name.StartsWith("70_2026") ||
                   name.StartsWith("71_2026") ||
                   name.StartsWith("72_2026") ||
                   name.StartsWith("73_2026") ||
                   name.StartsWith("74_2026") ||
                   name.StartsWith("75_2026") ||
                   name.StartsWith("76_2026") ||
                   name.StartsWith("77_2026") ||
                   name.StartsWith("78_2026") ||
                   name.StartsWith("79_2026") ||
                   name.StartsWith("80_2026") ||
                   name.Contains("Безымянный-Photoroom") ||
                   name.Contains("1290196515");
        }

        public static bool IsDefaultOrThemeSprite(string name)
        {
            if (string.IsNullOrEmpty(name)) return true;
            return name == "UISprite" ||
                   name == "Background" ||
                   name == "InputFieldBackground" ||
                   name == "Knob" ||
                   name == "Checkmark" ||
                   name == "DropdownArrow" ||
                   name.StartsWith("KaplaoUi_", StringComparison.OrdinalIgnoreCase) ||
                   name == "rounded_rect" ||
                   name == "rounded_border" ||
                   name == "pill" ||
                   name == "switch_track" ||
                   name == "soft_shadow" ||
                   name == "top_glow" ||
                   name == "circle" ||
                   name == "chevron_down";
        }

        public static bool IsProtectedArtImage(Image img)
        {
            if (img == null) return false;
            if (img is RawImage) return true;

            string name = img.gameObject.name;
            string parentName = img.transform.parent != null ? img.transform.parent.name : string.Empty;

            if (HasAncestorName(img.transform, "UsualToolSlots") ||
                HasAncestorName(img.transform, "CreateToolSlots") ||
                HasAncestorName(img.transform, "SelectionMovePad") ||
                HasAncestorName(img.transform, "MobileJoystick"))
            {
                return true;
            }

            if (name.StartsWith("Slot", StringComparison.OrdinalIgnoreCase) ||
                name.IndexOf("Slot", StringComparison.OrdinalIgnoreCase) >= 0 ||
                name.Equals("LayerPrevButton", StringComparison.OrdinalIgnoreCase) ||
                name.Equals("LayerNextButton", StringComparison.OrdinalIgnoreCase) ||
                name.IndexOf("Prev", StringComparison.OrdinalIgnoreCase) >= 0 ||
                name.IndexOf("Next", StringComparison.OrdinalIgnoreCase) >= 0 ||
                name.IndexOf("Arrow", StringComparison.OrdinalIgnoreCase) >= 0 ||
                name.IndexOf("Icon", StringComparison.OrdinalIgnoreCase) >= 0 ||
                name.Equals("SendButton", StringComparison.OrdinalIgnoreCase) ||
                name.Equals("InfoButton", StringComparison.OrdinalIgnoreCase) ||
                name.IndexOf("Unban", StringComparison.OrdinalIgnoreCase) >= 0 ||
                parentName.Equals("SendButton", StringComparison.OrdinalIgnoreCase) ||
                parentName.Equals("InfoButton", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }

            if (name.StartsWith("SkinToggle", StringComparison.OrdinalIgnoreCase) ||
                name.Equals("SkinRandomToggle", StringComparison.OrdinalIgnoreCase) ||
                name.Equals("Preview", StringComparison.OrdinalIgnoreCase) ||
                parentName.StartsWith("SkinToggle", StringComparison.OrdinalIgnoreCase) ||
                parentName.Equals("SkinRow", StringComparison.OrdinalIgnoreCase) ||
                HasAncestorName(img.transform, "SkinRow"))
            {
                return true;
            }

            if (name.Contains("SvImage") || name.Contains("HueImage") ||
                name.Contains("SvPicker") || name.Contains("HuePicker") ||
                name.StartsWith("Swatch_", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }

            if (name.Equals("Twist", StringComparison.OrdinalIgnoreCase) ||
                name.Contains("FileTree") || name.Contains("Cursor") ||
                name.Equals("TexturePreview", StringComparison.OrdinalIgnoreCase) ||
                name.Equals("BlockPreview", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }

            return false;
        }

        public static bool CanSafelyReplaceSprite(Image image, bool forceReplaceSprite = true)
        {
            if (image == null) return false;
            if (IsProtectedArtImage(image)) return false;

            Sprite currentSprite = image.sprite;
            if (currentSprite == null) return true;

            string name = currentSprite.name;
            if (IsDefaultOrThemeSprite(name)) return true;
            if (IsOldLegacyTextureName(name)) return true;

            return false;
        }

        public static bool CanSafelyReplaceSprite(Sprite currentSprite)
        {
            if (currentSprite == null)
                return true;

            string name = currentSprite.name;
            if (IsDefaultOrThemeSprite(name)) return true;
            if (IsOldLegacyTextureName(name)) return true;

            return false;
        }

        public static void StylePanel(GameObject panel, bool withShadow = true, bool withHeaderGlow = false, bool forceReplaceSprite = true)
        {
            if (panel == null)
                return;

            KaplaoUiTheme theme = KaplaoUiTheme.Instance;

            Image image = panel.GetComponent<Image>();
            if (image == null)
                image = panel.AddComponent<Image>();

            if (CanSafelyReplaceSprite(image, forceReplaceSprite))
            {
                image.sprite = KaplaoUiSprites.Rect(4);
                image.type = Image.Type.Sliced;
                image.pixelsPerUnitMultiplier = 1f;
            }
            image.color = theme.SurfacePrimary;

            // 3px solid #000000 ink border
            EnsureChildBorder(panel.transform, 4, 3, KaplaoUiTheme.TokenInkBorder);

            // Header glow & legacy soft shadow child objects are strictly banned by DESIGN.md
            DestroyChildIfExists(panel.transform, "UI_TopGlow");
            DestroyChildIfExists(panel.transform, "UI_Shadow");

            if (withShadow)
            {
                EnsureHardShadow(panel, new Vector2(8f, -8f), KaplaoUiTheme.TokenInkBorder);
            }
            else
            {
                RemoveHardShadow(panel);
            }

            KaplaoUiStyledElement marker = panel.GetComponent<KaplaoUiStyledElement>() ?? panel.AddComponent<KaplaoUiStyledElement>();
            marker.ElementType = StyledElementType.Panel;
            marker.Radius = 4;
            marker.WithShadow = withShadow;
            marker.WithHeaderGlow = false;
        }

        public static void StyleBackdrop(Image dimImage)
        {
            if (dimImage == null)
                return;

            KaplaoUiTheme theme = KaplaoUiTheme.Instance;
            dimImage.color = theme.BackdropDim;

            KaplaoUiStyledElement marker = dimImage.GetComponent<KaplaoUiStyledElement>() ?? dimImage.gameObject.AddComponent<KaplaoUiStyledElement>();
            marker.ElementType = StyledElementType.Backdrop;
        }

        public static void CenterPivotPreservingPosition(RectTransform rt)
        {
            if (rt == null) return;
            Vector2 newPivot = new Vector2(0.5f, 0.5f);
            if ((rt.pivot - newPivot).sqrMagnitude < 0.0001f) return;
            if (rt.GetComponent("RobloxStyleRect") != null) return;

            Vector2 size = rt.rect.size;
            if (size.sqrMagnitude < 0.01f) size = rt.sizeDelta;
            Vector2 deltaPivot = newPivot - rt.pivot;
            Vector3 deltaPos = new Vector3(deltaPivot.x * size.x * rt.localScale.x, deltaPivot.y * size.y * rt.localScale.y, 0f);
            rt.pivot = newPivot;
            rt.anchoredPosition += (Vector2)deltaPos;
        }

        public static void StyleButton(Button button, KaplaoButtonVariant variant = KaplaoButtonVariant.Secondary, bool forceReplaceSprite = true)
        {
            if (button == null)
                return;

            button.transition = Selectable.Transition.None;

            RectTransform btnRt = button.GetComponent<RectTransform>();
            if (btnRt != null && btnRt.anchorMin == btnRt.anchorMax)
            {
                CenterPivotPreservingPosition(btnRt);
            }

            KaplaoUiTheme theme = KaplaoUiTheme.Instance;
            var (normal, hover, press, border) = theme.GetButtonColors(variant);
            bool isGhostOrIcon = variant == KaplaoButtonVariant.Ghost || variant == KaplaoButtonVariant.Icon;

            Image image = button.targetGraphic as Image ?? button.GetComponent<Image>();
            bool isProtected = IsProtectedArtImage(image);
            int radius = isGhostOrIcon ? 2 : 2;

            if (image != null)
            {
                if (!isProtected && CanSafelyReplaceSprite(image, forceReplaceSprite))
                {
                    image.sprite = KaplaoUiSprites.Rect(radius);
                    image.type = Image.Type.Sliced;
                    image.pixelsPerUnitMultiplier = 1f;
                    image.color = normal;
                }
                else if (isProtected)
                {
                    image.color = Color.white;
                    image.preserveAspect = true;
                }
                else
                {
                    image.color = normal;
                }
            }

            ColorBlock colors = button.colors;
            colors.colorMultiplier = 1f;
            colors.fadeDuration = 0.08f;
            colors.normalColor = Color.white;
            colors.highlightedColor = Color.white;
            colors.pressedColor = Color.white;
            colors.selectedColor = Color.white;
            colors.disabledColor = Color.white;
            button.colors = colors;

            if (!isProtected)
            {
                EnsureChildBorder(button.transform, radius, 2, border);
            }
            else
            {
                DestroyChildIfExists(button.transform, "UI_Border");
            }

            DestroyChildIfExists(button.transform, "UI_BtnGlow");

            // Remove SaaS ripple effect if present
            KaplaoUiButtonRipple oldRipple = button.GetComponent<KaplaoUiButtonRipple>();
            if (oldRipple != null)
            {
                if (Application.isPlaying) UnityEngine.Object.Destroy(oldRipple);
                else UnityEngine.Object.DestroyImmediate(oldRipple);
            }

            Shadow hardShadow = null;
            bool hasShadow = !isProtected && !isGhostOrIcon;
            if (hasShadow)
            {
                hardShadow = EnsureHardShadow(button.gameObject, new Vector2(4f, -4f), KaplaoUiTheme.TokenInkBorder);
            }
            else
            {
                RemoveHardShadow(button.gameObject);
            }

            TextMeshProUGUI label = button.GetComponentInChildren<TextMeshProUGUI>();
            Color labelColor = theme.GetButtonTextColor(variant, button.interactable);
            if (label != null)
            {
                label.color = labelColor;
                label.alignment = TextAlignmentOptions.Center;
                label.raycastTarget = false;

                RectTransform labelRt = label.rectTransform;
                if (labelRt != null && !isProtected && labelRt.anchorMin.x < labelRt.anchorMax.x - 0.05f)
                {
                    if (labelRt.offsetMin.x < 8f)
                        labelRt.offsetMin = new Vector2(8f, labelRt.offsetMin.y);
                    if (labelRt.offsetMax.x > -8f)
                        labelRt.offsetMax = new Vector2(-8f, labelRt.offsetMax.y);
                }

                float targetMax = (btnRt != null && btnRt.rect.width > 0f && btnRt.rect.width < 85f) ? 13f : 15f;
                if (label.fontSize >= 16f && (btnRt == null || btnRt.rect.width <= 0f || btnRt.rect.width >= 170f))
                    targetMax = 16f;

                label.enableAutoSizing = true;
                label.fontSizeMax = targetMax;
                label.fontSizeMin = Mathf.Min(10f, targetMax);
                label.overflowMode = TextOverflowModes.Ellipsis;
                label.textWrappingMode = TextWrappingModes.NoWrap;
                label.fontStyle |= FontStyles.Bold;

                // Remove muddy shadows on button text (especially dark text on yellow/lime)
                Shadow txtShadow = label.GetComponent<Shadow>();
                if (txtShadow != null)
                {
                    if (Application.isPlaying) UnityEngine.Object.Destroy(txtShadow);
                    else UnityEngine.Object.DestroyImmediate(txtShadow);
                }
            }

            UiButtonLeanScale scale = button.GetComponent<UiButtonLeanScale>();
            if (scale == null)
                scale = button.gameObject.AddComponent<UiButtonLeanScale>();

            if (isProtected)
            {
                scale.SetScale(1.05f, 0.95f);
                scale.SetBaseColors(Color.white, Color.clear);
                scale.SetShadow(null, Vector2.zero, enabled: false);
                scale.SetPressDisplacement(false);
            }
            else
            {
                scale.SetScale(1.02f, 0.97f);
                scale.SetButtonColors(normal, hover, press, border);
                scale.SetShadow(hardShadow, new Vector2(4f, -4f), enabled: hasShadow);
                scale.SetPressDisplacement(true);
                if (label != null)
                    scale.SetManagedLabel(label, theme.GetButtonTextColor(variant, true));
            }

            KaplaoUiStyledElement marker = button.GetComponent<KaplaoUiStyledElement>() ?? button.gameObject.AddComponent<KaplaoUiStyledElement>();
            marker.ElementType = StyledElementType.Button;
            marker.ButtonVariant = variant;
            marker.Radius = radius;
            marker.WithShadow = hasShadow;
            marker.WithHeaderGlow = false;
        }

        public static void StyleInputField(TMP_InputField input, bool forceReplaceSprite = true)
        {
            if (input == null)
                return;

            KaplaoUiTheme theme = KaplaoUiTheme.Instance;
            bool isMultiLine = input.lineType != TMP_InputField.LineType.SingleLine;
            int radius = isMultiLine ? 0 : 2;
            Color bgSurface = isMultiLine
                ? new Color32(0x18, 0x18, 0x1D, 0xFF)
                : theme.InputSurface;

            Image bg = input.GetComponent<Image>();
            if (bg == null)
                bg = input.targetGraphic as Image;
            if (bg != null)
            {
                input.targetGraphic = bg;
                if (CanSafelyReplaceSprite(bg, forceReplaceSprite))
                {
                    bg.sprite = KaplaoUiSprites.Rect(radius);
                    bg.type = Image.Type.Sliced;
                    bg.pixelsPerUnitMultiplier = 1f;
                }
                bg.color = bgSurface;
            }

            input.transition = Selectable.Transition.None;
            ColorBlock colors = input.colors;
            colors.colorMultiplier = 1f;
            colors.fadeDuration = 0.08f;
            colors.normalColor = Color.white;
            colors.highlightedColor = Color.white;
            colors.pressedColor = Color.white;
            colors.selectedColor = Color.white;
            colors.disabledColor = new Color(0.5f, 0.5f, 0.5f, 0.5f);
            input.colors = colors;

            Color borderIdle = isMultiLine ? KaplaoUiTheme.TokenInkDivider : theme.InputBorder;
            Image border = EnsureChildBorder(input.transform, radius, 2, borderIdle);

            KaplaoUiInputFocusEffect focus = input.GetComponent<KaplaoUiInputFocusEffect>();
            if (isMultiLine)
            {
                if (focus != null)
                {
                    if (Application.isPlaying) UnityEngine.Object.Destroy(focus);
                    else UnityEngine.Object.DestroyImmediate(focus);
                }
            }
            else
            {
                if (focus == null)
                    focus = input.gameObject.AddComponent<KaplaoUiInputFocusEffect>();
                if (border != null)
                    focus.SetBorderGraphic(border);
            }

            if (input.textViewport != null)
            {
                RectMask2D mask = input.textViewport.GetComponent<RectMask2D>();
                if (mask == null)
                    mask = input.textViewport.gameObject.AddComponent<RectMask2D>();
            }

            if (input.placeholder is TextMeshProUGUI placeholder)
            {
                placeholder.color = theme.TextMuted;
                placeholder.raycastTarget = false;
            }

            if (input.textComponent != null)
            {
                input.textComponent.color = theme.TextPrimary;
                input.textComponent.raycastTarget = false;
            }

            KaplaoUiStyledElement marker = input.GetComponent<KaplaoUiStyledElement>() ?? input.gameObject.AddComponent<KaplaoUiStyledElement>();
            marker.ElementType = StyledElementType.InputField;
            marker.Radius = radius;
        }

        public static void StyleDropdown(TMP_Dropdown dropdown, bool forceReplaceSprite = true)
        {
            if (dropdown == null)
                return;

            KaplaoUiTheme theme = KaplaoUiTheme.Instance;
            dropdown.transition = Selectable.Transition.None;
            ColorBlock dColors = dropdown.colors;
            dColors.colorMultiplier = 1f;
            dColors.normalColor = Color.white;
            dColors.highlightedColor = Color.white;
            dColors.pressedColor = Color.white;
            dColors.selectedColor = Color.white;
            dColors.disabledColor = new Color(0.5f, 0.5f, 0.5f, 0.5f);
            dropdown.colors = dColors;

            Image bg = dropdown.GetComponent<Image>() ?? dropdown.targetGraphic as Image;
            if (bg != null)
            {
                dropdown.targetGraphic = bg;
                if (CanSafelyReplaceSprite(bg, forceReplaceSprite))
                {
                    bg.sprite = KaplaoUiSprites.Rect(2);
                    bg.type = Image.Type.Sliced;
                    bg.pixelsPerUnitMultiplier = 1f;
                }
                bg.color = KaplaoUiTheme.TokenSurfaceRaised;
            }

            EnsureChildBorder(dropdown.transform, 2, 2, KaplaoUiTheme.TokenInkBorder);

            if (dropdown.captionText != null)
            {
                dropdown.captionText.color = KaplaoUiTheme.TokenTextPrimary;
                dropdown.captionText.raycastTarget = false;
                RectTransform capRt = dropdown.captionText.rectTransform;
                if (capRt != null && capRt.anchorMin.x < capRt.anchorMax.x)
                {
                    if (capRt.offsetMin.x < 10f) capRt.offsetMin = new Vector2(10f, capRt.offsetMin.y);
                    if (capRt.offsetMax.x > -28f) capRt.offsetMax = new Vector2(-28f, capRt.offsetMax.y);
                }
            }

            Transform arrowTrans = dropdown.transform.Find("Arrow");
            if (arrowTrans == null)
            {
                GameObject arrowGo = new GameObject("Arrow", typeof(RectTransform), typeof(Image));
                arrowGo.transform.SetParent(dropdown.transform, false);
                arrowTrans = arrowGo.transform;
            }
            if (arrowTrans != null)
            {
                RectTransform arrowRt = arrowTrans as RectTransform;
                if (arrowRt != null)
                {
                    arrowRt.anchorMin = new Vector2(1f, 0.5f);
                    arrowRt.anchorMax = new Vector2(1f, 0.5f);
                    arrowRt.pivot = new Vector2(0.5f, 0.5f);
                    arrowRt.anchoredPosition = new Vector2(-14f, 0f);
                    arrowRt.sizeDelta = new Vector2(14f, 14f);
                }

                Image arrow = arrowTrans.GetComponent<Image>();
                if (arrow != null)
                {
                    arrow.sprite = KaplaoUiSprites.ChevronDown();
                    arrow.type = Image.Type.Simple;
                    arrow.preserveAspect = true;
                    arrow.color = KaplaoUiTheme.TokenTextPrimary;
                    arrow.raycastTarget = false;
                }
            }

            if (dropdown.template != null)
            {
                RectTransform templateRect = dropdown.template;
                Image templateBg = templateRect.GetComponent<Image>();
                if (templateBg != null)
                {
                    templateBg.sprite = KaplaoUiSprites.Rect(2);
                    templateBg.type = Image.Type.Sliced;
                    templateBg.pixelsPerUnitMultiplier = 1f;
                    templateBg.color = KaplaoUiTheme.TokenSurfacePanel;
                }

                EnsureChildBorder(templateRect, 2, 2, KaplaoUiTheme.TokenInkBorder);
                DestroyChildIfExists(templateRect, "UI_Shadow");
                EnsureHardShadow(templateRect.gameObject, new Vector2(4f, -4f), KaplaoUiTheme.TokenInkBorder);

                Transform viewport = templateRect.Find("Viewport");
                if (viewport != null)
                {
                    Mask oldMask = viewport.GetComponent<Mask>();
                    if (oldMask != null)
                    {
                        if (Application.isPlaying) UnityEngine.Object.Destroy(oldMask);
                        else UnityEngine.Object.DestroyImmediate(oldMask);
                    }

                    Image vpImg = viewport.GetComponent<Image>();
                    if (vpImg != null)
                    {
                        vpImg.color = new Color(0f, 0f, 0f, 0f);
                        vpImg.raycastTarget = false;
                    }

                    RectMask2D rectMask = viewport.GetComponent<RectMask2D>();
                    if (rectMask == null)
                        viewport.gameObject.AddComponent<RectMask2D>();

                    Transform item = viewport.Find("Content/Item");
                    if (item != null)
                    {
                        Toggle itemToggle = item.GetComponent<Toggle>();
                        if (itemToggle != null)
                        {
                            itemToggle.transition = Selectable.Transition.ColorTint;
                            ColorBlock iColors = itemToggle.colors;
                            iColors.colorMultiplier = 1f;
                            iColors.normalColor = Color.white;
                            iColors.highlightedColor = new Color(1.25f, 1.25f, 1.3f, 1f);
                            iColors.pressedColor = new Color(0.85f, 0.85f, 0.9f, 1f);
                            iColors.selectedColor = Color.white;
                            itemToggle.colors = iColors;
                        }

                        Image itemBg = item.Find("Item Background")?.GetComponent<Image>();
                        if (itemBg != null)
                        {
                            itemBg.sprite = KaplaoUiSprites.Rect(0);
                            itemBg.type = Image.Type.Sliced;
                            itemBg.color = KaplaoUiTheme.TokenSurfaceRaised;
                        }

                        Image itemCheck = item.Find("Item Checkmark")?.GetComponent<Image>();
                        if (itemCheck != null)
                        {
                            itemCheck.sprite = KaplaoUiSprites.Checkmark();
                            itemCheck.type = Image.Type.Simple;
                            itemCheck.preserveAspect = true;
                            itemCheck.color = KaplaoUiTheme.TokenAccentPrimary;
                        }

                        TextMeshProUGUI itemLabel = item.Find("Item Label")?.GetComponent<TextMeshProUGUI>()
                            ?? dropdown.itemText as TextMeshProUGUI;
                        if (itemLabel != null)
                        {
                            itemLabel.color = KaplaoUiTheme.TokenTextPrimary;
                            if (dropdown.captionText != null && dropdown.captionText.font != null)
                                itemLabel.font = dropdown.captionText.font;
                        }
                    }
                }
            }

            KaplaoUiStyledElement marker = dropdown.GetComponent<KaplaoUiStyledElement>() ?? dropdown.gameObject.AddComponent<KaplaoUiStyledElement>();
            marker.ElementType = StyledElementType.Dropdown;
            marker.Radius = 2;
        }

        public static void StyleSlider(Slider slider, Color? fillColorOverride = null)
        {
            if (slider == null)
                return;

            Transform bg = slider.transform.Find("Background");
            if (bg != null)
            {
                RectTransform bgRt = bg as RectTransform;
                if (bgRt != null)
                {
                    bgRt.anchorMin = new Vector2(0f, 0.5f);
                    bgRt.anchorMax = new Vector2(1f, 0.5f);
                    bgRt.pivot = new Vector2(0.5f, 0.5f);
                    bgRt.anchoredPosition = Vector2.zero;
                    bgRt.sizeDelta = new Vector2(0f, 10f);
                }

                Image bgImg = bg.GetComponent<Image>();
                if (bgImg != null)
                {
                    bgImg.sprite = KaplaoUiSprites.Rect(0);
                    bgImg.type = Image.Type.Sliced;
                    bgImg.color = KaplaoUiTheme.TokenAccentSecondary;
                }
                EnsureChildBorder(bg, 0, 2, KaplaoUiTheme.TokenInkBorder);
            }

            Transform fillArea = slider.transform.Find("Fill Area");
            if (fillArea != null)
            {
                RectTransform faRt = fillArea as RectTransform;
                if (faRt != null)
                {
                    faRt.anchorMin = new Vector2(0f, 0.5f);
                    faRt.anchorMax = new Vector2(1f, 0.5f);
                    faRt.pivot = new Vector2(0.5f, 0.5f);
                    faRt.anchoredPosition = Vector2.zero;
                    faRt.sizeDelta = new Vector2(-12f, 10f);
                }
            }

            Transform fill = slider.transform.Find("Fill Area/Fill");
            if (fill != null)
            {
                RectTransform fillRt = fill as RectTransform;
                if (fillRt != null)
                {
                    fillRt.anchorMin = new Vector2(0f, 0f);
                    fillRt.anchorMax = new Vector2(1f, 1f);
                    fillRt.offsetMin = Vector2.zero;
                    fillRt.offsetMax = Vector2.zero;
                }

                Image fillImg = fill.GetComponent<Image>();
                if (fillImg != null)
                {
                    fillImg.sprite = KaplaoUiSprites.Rect(0);
                    fillImg.type = Image.Type.Sliced;
                    if (fillColorOverride.HasValue)
                    {
                        fillImg.color = fillColorOverride.Value;
                    }
                    else
                    {
                        string lowerName = slider.name.ToLowerInvariant();
                        string parentName = slider.transform.parent != null ? slider.transform.parent.name.ToLowerInvariant() : string.Empty;
                        if (parentName.StartsWith("rrow") || lowerName == "r" || lowerName == "rslider" || lowerName.Contains("red"))
                            fillImg.color = KaplaoUiTheme.TokenAccentDanger;
                        else if (parentName.StartsWith("grow") || lowerName == "g" || lowerName == "gslider" || lowerName.Contains("green"))
                            fillImg.color = KaplaoUiTheme.TokenAccentSuccess;
                        else if (parentName.StartsWith("brow") || lowerName == "b" || lowerName == "bslider" || lowerName.Contains("blue"))
                            fillImg.color = new Color32(0x3B, 0x82, 0xF6, 0xFF);
                        else
                            fillImg.color = KaplaoUiTheme.TokenAccentPrimary;
                    }
                }
            }

            Transform handleArea = slider.transform.Find("Handle Slide Area");
            if (handleArea != null)
            {
                RectTransform haRt = handleArea as RectTransform;
                if (haRt != null)
                {
                    haRt.anchorMin = new Vector2(0f, 0.5f);
                    haRt.anchorMax = new Vector2(1f, 0.5f);
                    haRt.pivot = new Vector2(0.5f, 0.5f);
                    haRt.anchoredPosition = Vector2.zero;
                    haRt.sizeDelta = new Vector2(-12f, 22f);
                }
            }

            Transform handle = slider.transform.Find("Handle Slide Area/Handle");
            if (handle != null)
            {
                RectTransform hRt = handle as RectTransform;
                if (hRt != null)
                {
                    hRt.anchorMin = new Vector2(0.5f, 0.5f);
                    hRt.anchorMax = new Vector2(0.5f, 0.5f);
                    hRt.pivot = new Vector2(0.5f, 0.5f);
                    hRt.anchoredPosition = new Vector2(hRt.anchoredPosition.x, 0f);
                    hRt.sizeDelta = new Vector2(18f, 20f);
                }

                Image handleImg = handle.GetComponent<Image>();
                if (handleImg != null)
                {
                    handleImg.sprite = KaplaoUiSprites.Rect(2);
                    handleImg.type = Image.Type.Sliced;
                    handleImg.preserveAspect = false;
                    handleImg.color = KaplaoUiTheme.TokenTextPrimary;
                }

                EnsureChildBorder(handle, 2, 2, KaplaoUiTheme.TokenInkBorder);
                EnsureHardShadow(handle.gameObject, new Vector2(2f, -2f), KaplaoUiTheme.TokenInkBorder);

                UiButtonLeanScale scale = handle.GetComponent<UiButtonLeanScale>();
                if (scale == null)
                    scale = handle.gameObject.AddComponent<UiButtonLeanScale>();
                scale.SetButtonColors(
                    KaplaoUiTheme.TokenTextPrimary,
                    KaplaoUiTheme.TokenAccentPrimary,
                    KaplaoUiTheme.TokenAccentPrimaryHover,
                    KaplaoUiTheme.TokenInkBorder);
                scale.SetScale(1.04f, 0.96f);
                scale.SetPressDisplacement(false);
            }

            KaplaoUiStyledElement marker = slider.GetComponent<KaplaoUiStyledElement>() ?? slider.gameObject.AddComponent<KaplaoUiStyledElement>();
            marker.ElementType = StyledElementType.Slider;
        }

        public static void StyleToggleAsSwitch(Toggle toggle)
        {
            if (toggle == null)
                return;

            if (toggle.name.StartsWith("SkinToggle", StringComparison.OrdinalIgnoreCase) ||
                toggle.name.StartsWith("SkinRandom", StringComparison.OrdinalIgnoreCase))
            {
                return;
            }

            toggle.transition = Selectable.Transition.None;
            toggle.graphic = null;

            Transform bg = toggle.transform.Find("Background");
            if (bg == null)
                return;

            RectTransform bgRect = bg as RectTransform;
            if (bgRect != null)
            {
                bgRect.anchorMin = new Vector2(0f, 0.5f);
                bgRect.anchorMax = new Vector2(0f, 0.5f);
                bgRect.pivot = new Vector2(0f, 0.5f);
                bgRect.anchoredPosition = Vector2.zero;
                bgRect.sizeDelta = new Vector2(46f, 24f);
            }

            Image bgImg = bg.GetComponent<Image>();
            if (bgImg != null)
            {
                bgImg.sprite = KaplaoUiSprites.SwitchTrack();
                bgImg.type = Image.Type.Sliced;
                bgImg.pixelsPerUnitMultiplier = 1f;
                bgImg.color = toggle.isOn
                    ? KaplaoUiTheme.TokenAccentSuccess
                    : KaplaoUiTheme.TokenBgVoid;
            }

            Color offBorder = new Color32(0x52, 0x52, 0x5E, 0xFF);
            Image borderImg = EnsureChildBorder(bg, 2, 2, toggle.isOn ? KaplaoUiTheme.TokenInkBorder : offBorder);

            Transform checkmark = bg.Find("Checkmark");
            if (checkmark != null)
            {
                Image checkImg = checkmark.GetComponent<Image>();
                if (checkImg != null)
                {
                    checkImg.sprite = KaplaoUiSprites.Rect(0);
                    checkImg.type = Image.Type.Sliced;
                    checkImg.preserveAspect = false;
                    checkImg.color = toggle.isOn ? KaplaoUiTheme.TokenTextOnAccent : KaplaoUiTheme.TokenTextMuted;
                    checkImg.raycastTarget = false;
                }

                Shadow shadow = checkmark.GetComponent<Shadow>();
                if (shadow != null)
                {
                    if (Application.isPlaying) UnityEngine.Object.Destroy(shadow);
                    else UnityEngine.Object.DestroyImmediate(shadow);
                }

                RectTransform checkRect = checkmark as RectTransform;
                if (checkRect != null)
                {
                    checkRect.anchorMin = new Vector2(0.5f, 0.5f);
                    checkRect.anchorMax = new Vector2(0.5f, 0.5f);
                    checkRect.pivot = new Vector2(0.5f, 0.5f);
                    checkRect.sizeDelta = new Vector2(14f, 14f);

                    KaplaoUiToggleAnimator anim = toggle.GetComponent<KaplaoUiToggleAnimator>();
                    if (anim == null)
                        anim = toggle.gameObject.AddComponent<KaplaoUiToggleAnimator>();

                    anim.Configure(checkRect, bgImg, -11f, 11f, borderImg, checkImg);
                }
            }

            Transform labelTrans = toggle.transform.Find("Label");
            if (labelTrans != null)
            {
                TextMeshProUGUI label = labelTrans.GetComponent<TextMeshProUGUI>();
                if (label != null)
                {
                    RectTransform labelRect = labelTrans as RectTransform;
                    if (labelRect != null)
                    {
                        labelRect.offsetMin = new Vector2(54f, labelRect.offsetMin.y);
                    }
                    label.color = KaplaoUiTheme.TokenTextPrimary;
                    label.alignment = TextAlignmentOptions.MidlineLeft;
                    label.enableAutoSizing = true;
                    label.fontSizeMin = 12f;
                    label.fontSizeMax = 16f;
                }
            }

            KaplaoUiStyledElement marker = toggle.GetComponent<KaplaoUiStyledElement>() ?? toggle.gameObject.AddComponent<KaplaoUiStyledElement>();
            marker.ElementType = StyledElementType.ToggleSwitch;
        }

        /// <summary>
        /// Raised row (#242429 idle, #303038 hover) with crisp 2px outer ink border so rows pop from #1A1A1E panels.
        /// </summary>
        public static void StyleCardRow(GameObject row, bool forceReplaceSprite = true)
        {
            if (row == null)
                return;

            Color idleBg = KaplaoUiTheme.TokenSurfaceRaised;
            Color hoverBg = new Color32(0x30, 0x30, 0x38, 0xFF);
            Color pressBg = new Color32(0x1E, 0x1E, 0x24, 0xFF);

            Image img = row.GetComponent<Image>();
            if (img == null)
                img = row.AddComponent<Image>();

            if (CanSafelyReplaceSprite(img, forceReplaceSprite))
            {
                img.sprite = KaplaoUiSprites.Rect(2);
                img.type = Image.Type.Sliced;
                img.pixelsPerUnitMultiplier = 1f;
            }
            img.color = idleBg;

            EnsureChildBorder(row.transform, 2, 2, KaplaoUiTheme.TokenInkBorder);
            DestroyChildIfExists(row.transform, "UI_Shadow");
            DestroyChildIfExists(row.transform, "UI_Divider");
            RemoveHardShadow(row);

            UiButtonLeanScale scale = row.GetComponent<UiButtonLeanScale>();
            if (scale == null)
                scale = row.AddComponent<UiButtonLeanScale>();
            scale.SetButtonColors(idleBg, hoverBg, pressBg, KaplaoUiTheme.TokenInkBorder);
            scale.SetScale(1.01f, 0.99f);
            scale.SetPressDisplacement(false);
            scale.SetShadow(null, Vector2.zero, enabled: false);

            KaplaoUiStyledElement marker = row.GetComponent<KaplaoUiStyledElement>() ?? row.AddComponent<KaplaoUiStyledElement>();
            marker.ElementType = StyledElementType.Card;
            marker.Radius = 2;
            marker.WithShadow = false;
            marker.WithHeaderGlow = false;
        }

        public static Image EnsureRowDivider(Transform rowTransform, Color? colorOpt = null)
        {
            if (rowTransform == null)
                return null;

            Color divColor = colorOpt ?? KaplaoUiTheme.TokenInkDivider;
            Transform existing = rowTransform.Find("UI_Divider");
            GameObject divObj;
            if (existing != null)
            {
                divObj = existing.gameObject;
            }
            else
            {
                divObj = new GameObject("UI_Divider", typeof(RectTransform), typeof(Image), typeof(LayoutElement));
                divObj.transform.SetParent(rowTransform, false);
            }

            RectTransform rect = divObj.GetComponent<RectTransform>();
            rect.anchorMin = new Vector2(0f, 0f);
            rect.anchorMax = new Vector2(1f, 0f);
            rect.pivot = new Vector2(0.5f, 0f);
            rect.offsetMin = Vector2.zero;
            rect.offsetMax = new Vector2(0f, 2f);

            Image divImg = divObj.GetComponent<Image>();
            divImg.sprite = KaplaoUiSprites.Rect(0);
            divImg.type = Image.Type.Sliced;
            divImg.color = divColor;
            divImg.raycastTarget = false;

            LayoutElement layout = divObj.GetComponent<LayoutElement>();
            if (layout != null)
                layout.ignoreLayout = true;

            return divImg;
        }

        public static void StyleScrollView(ScrollRect scrollRect)
        {
            if (scrollRect == null)
                return;

            scrollRect.scrollSensitivity = 14f;

            // Remove any legacy Mask on the ScrollRect GO itself (replaces solid-black or grey UISprite masks)
            Mask rootMask = scrollRect.GetComponent<Mask>();
            if (rootMask != null)
            {
                if (Application.isPlaying) UnityEngine.Object.Destroy(rootMask);
                else UnityEngine.Object.DestroyImmediate(rootMask);
            }

            bool isDropdownTemplate = scrollRect.gameObject.name == "Template" || scrollRect.GetComponentInParent<TMP_Dropdown>(true) != null;
            if (!isDropdownTemplate)
            {
                Image scrollBg = scrollRect.GetComponent<Image>();
                if (scrollBg != null)
                {
                    scrollBg.sprite = KaplaoUiSprites.Rect(0);
                    scrollBg.type = Image.Type.Sliced;
                    scrollBg.pixelsPerUnitMultiplier = 1f;
                    scrollBg.color = KaplaoUiTheme.TokenBgVoid;
                    scrollBg.raycastTarget = true;
                }

                // Ensure clipping works even on single-object ScrollRects without Viewport child
                if (scrollRect.viewport == null || scrollRect.viewport == scrollRect.GetComponent<RectTransform>())
                {
                    if (scrollRect.GetComponent<RectMask2D>() == null)
                        scrollRect.gameObject.AddComponent<RectMask2D>();
                }
            }

            Transform viewport = scrollRect.viewport != null ? scrollRect.viewport.transform : scrollRect.transform.Find("Viewport");
            if (viewport != null && viewport != scrollRect.transform)
            {
                Mask oldMask = viewport.GetComponent<Mask>();
                if (oldMask != null)
                {
                    if (Application.isPlaying) UnityEngine.Object.Destroy(oldMask);
                    else UnityEngine.Object.DestroyImmediate(oldMask);
                }

                Image vpImg = viewport.GetComponent<Image>();
                if (vpImg != null)
                {
                    vpImg.color = new Color(0f, 0f, 0f, 0f);
                    vpImg.raycastTarget = false;
                }

                RectMask2D rectMask = viewport.GetComponent<RectMask2D>();
                if (rectMask == null)
                    viewport.gameObject.AddComponent<RectMask2D>();
            }

            if (scrollRect.verticalScrollbar != null)
            {
                Scrollbar bar = scrollRect.verticalScrollbar;
                Image barBg = bar.GetComponent<Image>();
                if (barBg != null)
                {
                    barBg.sprite = KaplaoUiSprites.Rect(0);
                    barBg.type = Image.Type.Sliced;
                    barBg.color = KaplaoUiTheme.TokenBgVoid;
                }

                if (bar.handleRect != null)
                {
                    Image handleImg = bar.handleRect.GetComponent<Image>();
                    if (handleImg != null)
                    {
                        handleImg.sprite = KaplaoUiSprites.Rect(0);
                        handleImg.type = Image.Type.Sliced;
                        handleImg.color = KaplaoUiTheme.TokenInkDivider;
                    }
                }
            }
        }

        public static KaplaoButtonVariant DetermineButtonVariant(GameObject buttonObj)
        {
            if (buttonObj == null)
                return KaplaoButtonVariant.Secondary;

            string name = buttonObj.name;
            TextMeshProUGUI label = buttonObj.GetComponentInChildren<TextMeshProUGUI>();
            string text = label != null ? label.text : string.Empty;

            string combined = (name + " " + text).ToLowerInvariant();

            if (combined.Contains("delete") ||
                combined.Contains("ban") ||
                combined.Contains("kick") ||
                combined.Contains("reject") ||
                combined.Contains("signout") ||
                combined.Contains("sign out") ||
                combined.Contains("stop") ||
                combined.Contains("exit without"))
            {
                return KaplaoButtonVariant.Danger;
            }

            if (combined.Contains("play") ||
                combined.Contains("start") ||
                combined.Contains("continue") ||
                combined.Contains("publish") ||
                combined.Contains("createnewworld") ||
                combined.Contains("create new world") ||
                combined.Contains("accept") ||
                combined.Contains("confirm") ||
                combined.Contains("connect") ||
                combined.Contains("send") ||
                combined.Contains("signin") ||
                combined.Contains("sign in") ||
                combined.Contains("trade") ||
                combined.Contains("run"))
            {
                return KaplaoButtonVariant.Primary;
            }

            if (combined.Contains("save") || combined.Contains("apply"))
            {
                return KaplaoButtonVariant.Success;
            }

            if (text.Equals("×") || text.Equals("x", StringComparison.OrdinalIgnoreCase) ||
                name.Equals("closexbutton", StringComparison.OrdinalIgnoreCase) ||
                name.Equals("xbutton", StringComparison.OrdinalIgnoreCase))
            {
                return KaplaoButtonVariant.Secondary;
            }

            if (name.Equals("closebutton", StringComparison.OrdinalIgnoreCase) ||
                name.Equals("cancelbutton", StringComparison.OrdinalIgnoreCase) ||
                combined.Contains("close") ||
                combined.Contains("cancel"))
            {
                return KaplaoButtonVariant.Secondary;
            }

            return KaplaoButtonVariant.Secondary;
        }

        public static Image EnsureChildBorder(Transform parent, int radius, int thickness, Color color)
        {
            Transform existing = parent.Find("UI_Border");
            GameObject borderObj;
            if (existing != null)
            {
                borderObj = existing.gameObject;
            }
            else
            {
                borderObj = new GameObject("UI_Border", typeof(RectTransform), typeof(Image), typeof(LayoutElement));
                borderObj.transform.SetParent(parent, false);
            }

            RectTransform rect = borderObj.GetComponent<RectTransform>();
            rect.anchorMin = Vector2.zero;
            rect.anchorMax = Vector2.one;
            rect.offsetMin = Vector2.zero;
            rect.offsetMax = Vector2.zero;

            int clampedRadius = Mathf.Clamp(radius, 0, 4);
            Image borderImg = borderObj.GetComponent<Image>();
            borderImg.sprite = KaplaoUiSprites.RectBorder(clampedRadius, thickness);
            borderImg.type = Image.Type.Sliced;
            borderImg.pixelsPerUnitMultiplier = 1f;
            borderImg.raycastTarget = false;
            borderImg.color = color;

            LayoutElement layout = borderObj.GetComponent<LayoutElement>();
            if (layout != null)
                layout.ignoreLayout = true;

            return borderImg;
        }

        public static Shadow EnsureHardShadow(GameObject target, Vector2 distance, Color color)
        {
            if (target == null)
                return null;

            Shadow shadow = target.GetComponent<Shadow>();
            if (shadow == null)
                shadow = target.AddComponent<Shadow>();

            shadow.effectColor = color;
            shadow.effectDistance = distance;
            shadow.useGraphicAlpha = true;
            shadow.enabled = true;
            return shadow;
        }

        public static void RemoveHardShadow(GameObject target)
        {
            if (target == null)
                return;

            Shadow shadow = target.GetComponent<Shadow>();
            if (shadow != null)
            {
                if (Application.isPlaying) UnityEngine.Object.Destroy(shadow);
                else UnityEngine.Object.DestroyImmediate(shadow);
            }
        }

        public static Image EnsureChildTopGlow(Transform parent, int radius = 4)
        {
            DestroyChildIfExists(parent, "UI_TopGlow");
            return null;
        }

        public static Image EnsureChildShadow(Transform parent, int radius = 4, int spread = 0, Color? colorOpt = null)
        {
            DestroyChildIfExists(parent, "UI_Shadow");
            if (parent != null)
                EnsureHardShadow(parent.gameObject, new Vector2(8f, -8f), colorOpt ?? KaplaoUiTheme.TokenInkBorder);
            return null;
        }

        public static Image EnsureChildButtonGlow(Transform button, int radius = 2)
        {
            DestroyChildIfExists(button, "UI_BtnGlow");
            return null;
        }

        public static void DestroyChildIfExists(Transform parent, string childName)
        {
            if (parent == null) return;
            Transform child = parent.Find(childName);
            if (child != null)
            {
                if (Application.isPlaying) UnityEngine.Object.Destroy(child.gameObject);
                else UnityEngine.Object.DestroyImmediate(child.gameObject);
            }
        }

        public static void StyleHierarchy(Transform root, bool forceReplaceSprites = true)
        {
            if (root == null) return;

            ScrollRect[] scrolls = root.GetComponentsInChildren<ScrollRect>(true);
            for (int i = 0; i < scrolls.Length; i++)
            {
                if (scrolls[i] != null) StyleScrollView(scrolls[i]);
            }

            Button[] buttons = root.GetComponentsInChildren<Button>(true);
            for (int i = 0; i < buttons.Length; i++)
            {
                Button btn = buttons[i];
                if (btn == null) continue;
                KaplaoButtonVariant variant = DetermineButtonVariant(btn.gameObject);
                StyleButton(btn, variant, forceReplaceSprites);
            }

            TMP_InputField[] inputs = root.GetComponentsInChildren<TMP_InputField>(true);
            for (int i = 0; i < inputs.Length; i++)
            {
                if (inputs[i] != null) StyleInputField(inputs[i], forceReplaceSprites);
            }

            TMP_Dropdown[] dropdowns = root.GetComponentsInChildren<TMP_Dropdown>(true);
            for (int i = 0; i < dropdowns.Length; i++)
            {
                if (dropdowns[i] != null) StyleDropdown(dropdowns[i], forceReplaceSprites);
            }

            Slider[] sliders = root.GetComponentsInChildren<Slider>(true);
            for (int i = 0; i < sliders.Length; i++)
            {
                if (sliders[i] != null) StyleSlider(sliders[i]);
            }

            Toggle[] toggles = root.GetComponentsInChildren<Toggle>(true);
            for (int i = 0; i < toggles.Length; i++)
            {
                Toggle t = toggles[i];
                if (t == null) continue;
                if (t.name.StartsWith("Skin", StringComparison.OrdinalIgnoreCase) ||
                    (t.transform.parent != null && t.transform.parent.name.StartsWith("Skin", StringComparison.OrdinalIgnoreCase)))
                    continue;
                StyleToggleAsSwitch(t);
            }
        }

        public static void ApplyRuntimePolish(Transform root)
        {
            StyleHierarchy(root, forceReplaceSprites: true);
        }
    }
}
