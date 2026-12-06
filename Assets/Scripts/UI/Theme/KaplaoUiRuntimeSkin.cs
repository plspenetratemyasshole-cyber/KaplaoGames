using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace KaplaoGames.UI.Theme
{
    /// <summary>
    /// Runtime skin applicator. Attached to Canvas in MainMenu and SampleScene.
    /// Re-links sharp Neo-Brutalist 9-slice sprites and theme assets for builds and Play Mode.
    /// </summary>
    [DisallowMultipleComponent]
    [AddComponentMenu("Kaplao/UI/Runtime Skin")]
    public class KaplaoUiRuntimeSkin : MonoBehaviour
    {
        void Awake()
        {
            ApplySkin(transform);
        }

        public static void ApplySkin(Transform root)
        {
            if (root == null)
                return;

            KaplaoUiStyledElement[] elements = root.GetComponentsInChildren<KaplaoUiStyledElement>(true);
            for (int i = 0; i < elements.Length; i++)
            {
                KaplaoUiStyledElement el = elements[i];
                if (el == null) continue;

                switch (el.ElementType)
                {
                    case StyledElementType.Panel:
                        Image pImg = el.GetComponent<Image>();
                        int pRadius = Mathf.Clamp(el.Radius, 0, 4);
                        if (pRadius == 0) pRadius = 4;
                        if (pImg != null && !KaplaoUiStyler.IsProtectedArtImage(pImg) && (pImg.sprite == null || KaplaoUiStyler.CanSafelyReplaceSprite(pImg.sprite)))
                        {
                            pImg.sprite = KaplaoUiSprites.Rect(pRadius);
                            pImg.type = Image.Type.Sliced;
                            pImg.pixelsPerUnitMultiplier = 1f;
                        }
                        Transform border = el.transform.Find("UI_Border");
                        if (border != null && border.TryGetComponent(out Image bImg))
                        {
                            bImg.sprite = KaplaoUiSprites.RectBorder(pRadius, 3);
                            bImg.type = Image.Type.Sliced;
                            bImg.pixelsPerUnitMultiplier = 1f;
                            bImg.color = KaplaoUiTheme.TokenInkBorder;
                        }
                        DestroyChild(el.transform, "UI_Shadow");
                        DestroyChild(el.transform, "UI_TopGlow");
                        if (el.WithShadow)
                            KaplaoUiStyler.EnsureHardShadow(el.gameObject, new Vector2(8f, -8f), KaplaoUiTheme.TokenInkBorder);
                        break;

                    case StyledElementType.Card:
                        Image cImg = el.GetComponent<Image>();
                        if (cImg != null && !KaplaoUiStyler.IsProtectedArtImage(cImg) && (cImg.sprite == null || KaplaoUiStyler.CanSafelyReplaceSprite(cImg.sprite)))
                        {
                            cImg.sprite = KaplaoUiSprites.Rect(2);
                            cImg.type = Image.Type.Sliced;
                            cImg.pixelsPerUnitMultiplier = 1f;
                        }
                        Transform cardBorder = el.transform.Find("UI_Border");
                        if (cardBorder != null && cardBorder.TryGetComponent(out Image cbImg))
                        {
                            cbImg.sprite = KaplaoUiSprites.RectBorder(2, 2);
                            cbImg.type = Image.Type.Sliced;
                            cbImg.pixelsPerUnitMultiplier = 1f;
                        }
                        DestroyChild(el.transform, "UI_Shadow");
                        DestroyChild(el.transform, "UI_Divider");
                        break;

                    case StyledElementType.Button:
                        Button btn = el.GetComponent<Button>();
                        int bRadius = Mathf.Clamp(el.Radius, 0, 4);
                        if (bRadius == 0) bRadius = 2;
                        if (btn != null)
                        {
                            Image bImage = btn.targetGraphic as Image ?? btn.GetComponent<Image>();
                            if (bImage != null && !KaplaoUiStyler.IsProtectedArtImage(bImage) && (bImage.sprite == null || KaplaoUiStyler.CanSafelyReplaceSprite(bImage.sprite)))
                            {
                                bImage.sprite = KaplaoUiSprites.Rect(bRadius);
                                bImage.type = Image.Type.Sliced;
                                bImage.pixelsPerUnitMultiplier = 1f;
                            }
                        }
                        Transform btnBorder = el.transform.Find("UI_Border");
                        if (btnBorder != null && btnBorder.TryGetComponent(out Image bbImg))
                        {
                            bbImg.sprite = KaplaoUiSprites.RectBorder(bRadius, 2);
                            bbImg.type = Image.Type.Sliced;
                            bbImg.pixelsPerUnitMultiplier = 1f;
                        }
                        DestroyChild(el.transform, "UI_BtnGlow");
                        break;

                    case StyledElementType.InputField:
                        TMP_InputField input = el.GetComponent<TMP_InputField>();
                        if (input != null)
                        {
                            Image inImg = input.targetGraphic as Image ?? input.GetComponent<Image>();
                            if (inImg != null && !KaplaoUiStyler.IsProtectedArtImage(inImg) && (inImg.sprite == null || KaplaoUiStyler.CanSafelyReplaceSprite(inImg.sprite)))
                            {
                                inImg.sprite = KaplaoUiSprites.Rect(2);
                                inImg.type = Image.Type.Sliced;
                                inImg.pixelsPerUnitMultiplier = 1f;
                            }
                        }
                        Transform inBorder = el.transform.Find("UI_Border");
                        if (inBorder != null && inBorder.TryGetComponent(out Image ibImg))
                        {
                            ibImg.sprite = KaplaoUiSprites.RectBorder(2, 2);
                            ibImg.type = Image.Type.Sliced;
                            ibImg.pixelsPerUnitMultiplier = 1f;
                        }
                        break;

                    case StyledElementType.Dropdown:
                        TMP_Dropdown drop = el.GetComponent<TMP_Dropdown>();
                        if (drop != null)
                        {
                            Image dropImg = drop.targetGraphic as Image ?? drop.GetComponent<Image>();
                            if (dropImg != null && !KaplaoUiStyler.IsProtectedArtImage(dropImg) && (dropImg.sprite == null || KaplaoUiStyler.CanSafelyReplaceSprite(dropImg.sprite)))
                            {
                                dropImg.sprite = KaplaoUiSprites.Rect(2);
                                dropImg.type = Image.Type.Sliced;
                                dropImg.pixelsPerUnitMultiplier = 1f;
                            }
                            Transform dBorder = drop.transform.Find("UI_Border");
                            if (dBorder != null && dBorder.TryGetComponent(out Image dbImg))
                            {
                                dbImg.sprite = KaplaoUiSprites.RectBorder(2, 2);
                                dbImg.type = Image.Type.Sliced;
                            }
                            Transform dArrow = drop.transform.Find("Arrow");
                            if (dArrow != null && dArrow.TryGetComponent(out Image daImg))
                            {
                                daImg.sprite = KaplaoUiSprites.ChevronDown();
                                daImg.preserveAspect = true;
                            }
                            if (drop.template != null)
                            {
                                Transform tBorder = drop.template.Find("UI_Border");
                                if (tBorder != null && tBorder.TryGetComponent(out Image tbImg))
                                {
                                    tbImg.sprite = KaplaoUiSprites.RectBorder(2, 2);
                                    tbImg.type = Image.Type.Sliced;
                                }
                                Transform vp = drop.template.Find("Viewport");
                                if (vp != null)
                                {
                                    Mask vpMask = vp.GetComponent<Mask>();
                                    if (vpMask != null) Destroy(vpMask);
                                    if (vp.GetComponent<RectMask2D>() == null) vp.gameObject.AddComponent<RectMask2D>();
                                }
                            }
                        }
                        break;

                    case StyledElementType.Slider:
                        Slider slider = el.GetComponent<Slider>();
                        if (slider != null)
                        {
                            Transform bg = slider.transform.Find("Background");
                            if (bg != null && bg.TryGetComponent(out Image bgImg))
                            {
                                bgImg.sprite = KaplaoUiSprites.Rect(0);
                                bgImg.type = Image.Type.Sliced;
                            }
                            Transform bgBorder = bg != null ? bg.Find("UI_Border") : null;
                            if (bgBorder != null && bgBorder.TryGetComponent(out Image bgbImg))
                            {
                                bgbImg.sprite = KaplaoUiSprites.RectBorder(0, 2);
                                bgbImg.type = Image.Type.Sliced;
                            }
                            Transform fill = slider.transform.Find("Fill Area/Fill");
                            if (fill != null && fill.TryGetComponent(out Image fillImg))
                            {
                                fillImg.sprite = KaplaoUiSprites.Rect(0);
                                fillImg.type = Image.Type.Sliced;
                            }
                            Transform handle = slider.transform.Find("Handle Slide Area/Handle");
                            if (handle != null && handle.TryGetComponent(out Image handleImg))
                            {
                                handleImg.sprite = KaplaoUiSprites.Rect(2);
                                handleImg.type = Image.Type.Sliced;
                            }
                            Transform handleBorder = handle != null ? handle.Find("UI_Border") : null;
                            if (handleBorder != null && handleBorder.TryGetComponent(out Image hbImg))
                            {
                                hbImg.sprite = KaplaoUiSprites.RectBorder(2, 2);
                                hbImg.type = Image.Type.Sliced;
                            }
                        }
                        break;

                    case StyledElementType.ToggleSwitch:
                        Toggle toggle = el.GetComponent<Toggle>();
                        if (toggle != null)
                        {
                            Transform tBg = toggle.transform.Find("Background");
                            if (tBg != null && tBg.TryGetComponent(out Image tBgImg))
                            {
                                tBgImg.sprite = KaplaoUiSprites.SwitchTrack();
                                tBgImg.type = Image.Type.Sliced;
                                tBgImg.pixelsPerUnitMultiplier = 1f;
                            }
                            Transform tBorder = tBg != null ? tBg.Find("UI_Border") : null;
                            if (tBorder != null && tBorder.TryGetComponent(out Image tBorderImg))
                            {
                                tBorderImg.sprite = KaplaoUiSprites.RectBorder(2, 2);
                                tBorderImg.type = Image.Type.Sliced;
                            }
                            Transform checkmark = tBg != null ? tBg.Find("Checkmark") : null;
                            if (checkmark != null && checkmark.TryGetComponent(out Image checkImg))
                            {
                                checkImg.sprite = KaplaoUiSprites.Rect(0);
                                checkImg.type = Image.Type.Sliced;
                                checkImg.preserveAspect = false;
                            }
                        }
                        break;
                }
            }

            // Safety sweep: ensure no UI_Border anywhere ever renders with a missing sprite (solid opaque rectangle bug).
            Image[] allImages = root.GetComponentsInChildren<Image>(true);
            for (int i = 0; i < allImages.Length; i++)
            {
                Image img = allImages[i];
                if (img != null && img.name == "UI_Border" && img.sprite == null)
                {
                    img.sprite = KaplaoUiSprites.RectBorder(2, 2);
                    img.type = Image.Type.Sliced;
                    img.pixelsPerUnitMultiplier = 1f;
                    img.raycastTarget = false;
                }
            }
        }

        static void DestroyChild(Transform parent, string name)
        {
            if (parent == null) return;
            Transform child = parent.Find(name);
            if (child != null)
            {
                if (Application.isPlaying) Destroy(child.gameObject);
                else DestroyImmediate(child.gameObject);
            }
        }
    }
}
