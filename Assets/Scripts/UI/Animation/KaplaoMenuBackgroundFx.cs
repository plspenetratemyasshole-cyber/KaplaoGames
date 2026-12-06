using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;
using KaplaoGames.UI.Theme;

namespace KaplaoGames.UI.Animation
{
    /// <summary>
    /// Crisp arcade backdrop for MainMenu (DESIGN.md: zero glowing orbs or blur, sharp geometric particles).
    /// </summary>
    [DisallowMultipleComponent]
    [AddComponentMenu("Kaplao/UI/Menu Background FX")]
    public class KaplaoMenuBackgroundFx : MonoBehaviour
    {
        [Header("Arcade Backdrop Settings")]
        [SerializeField] bool transparentForParallax = true;
        [SerializeField] int pixelCount = 16;

        readonly List<PixelState> pixels = new();
        Vector2 currentMouseOffset;

        struct PixelState
        {
            public RectTransform transform;
            public Image image;
            public float x;
            public float y;
            public float speedY;
            public float baseAlpha;
        }

        void Awake()
        {
            transform.SetAsFirstSibling();
            BuildFx();
        }

        public void BuildFx()
        {
            for (int i = transform.childCount - 1; i >= 0; i--)
            {
                Transform child = transform.GetChild(i);
                if (child.name.StartsWith("FX_"))
                    Destroy(child.gameObject);
            }

            pixels.Clear();

            Image baseImg = GetComponent<Image>();
            if (baseImg == null)
                baseImg = gameObject.AddComponent<Image>();

            baseImg.sprite = null;
            baseImg.color = transparentForParallax
                ? new Color(KaplaoUiTheme.TokenBgVoid.r, KaplaoUiTheme.TokenBgVoid.g, KaplaoUiTheme.TokenBgVoid.b, 0.55f)
                : KaplaoUiTheme.TokenBgVoid;
            baseImg.raycastTarget = false;

            for (int i = 0; i < pixelCount; i++)
            {
                CreateArcadePixel(i);
            }
        }

        void CreateArcadePixel(int index)
        {
            GameObject pxObj = new GameObject($"FX_Pixel_{index}", typeof(RectTransform), typeof(Image));
            pxObj.transform.SetParent(transform, false);

            RectTransform rt = pxObj.GetComponent<RectTransform>();
            rt.anchorMin = new Vector2(0.5f, 0.5f);
            rt.anchorMax = new Vector2(0.5f, 0.5f);
            rt.pivot = new Vector2(0.5f, 0.5f);
            float s = (index % 3 == 0) ? 8f : 4f;
            rt.sizeDelta = new Vector2(s, s);

            Image img = pxObj.GetComponent<Image>();
            img.sprite = KaplaoUiSprites.Rect(0);
            bool yellow = index % 4 == 0;
            float baseAlpha = yellow ? 0.35f : 0.25f;
            Color c = yellow ? KaplaoUiTheme.TokenAccentPrimary : KaplaoUiTheme.TokenInkDivider;
            c.a = baseAlpha;
            img.color = c;
            img.raycastTarget = false;

            pixels.Add(new PixelState
            {
                transform = rt,
                image = img,
                x = UnityEngine.Random.Range(-640f, 640f),
                y = UnityEngine.Random.Range(-480f, 480f),
                speedY = UnityEngine.Random.Range(14f, 34f),
                baseAlpha = baseAlpha
            });
        }

        void Update()
        {
            float dt = Time.unscaledDeltaTime;

            Vector2 targetOffset = Vector2.zero;
            if (Screen.width > 0 && Screen.height > 0)
            {
                Vector2 mouseNorm = new Vector2(
                    Mathf.Clamp((Input.mousePosition.x / Screen.width) - 0.5f, -0.5f, 0.5f),
                    Mathf.Clamp((Input.mousePosition.y / Screen.height) - 0.5f, -0.5f, 0.5f)
                );
                targetOffset = new Vector2(-mouseNorm.x * 24f, -mouseNorm.y * 18f);
            }
            currentMouseOffset = Vector2.Lerp(currentMouseOffset, targetOffset, 1f - Mathf.Exp(-8f * dt));

            for (int i = 0; i < pixels.Count; i++)
            {
                PixelState p = pixels[i];
                if (p.transform != null)
                {
                    p.y += p.speedY * dt;
                    if (p.y > 540f)
                    {
                        p.y = -540f;
                        p.x = UnityEngine.Random.Range(-640f, 640f);
                    }

                    p.transform.anchoredPosition = new Vector2(p.x, p.y) + currentMouseOffset;
                    pixels[i] = p;
                }
            }
        }
    }
}
