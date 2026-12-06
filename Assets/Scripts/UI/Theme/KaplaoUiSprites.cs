using System;
using System.Collections.Generic;
using UnityEngine;
#if UNITY_EDITOR
using System.IO;
using UnityEditor;
#endif

namespace KaplaoGames.UI.Theme
{
    /// <summary>
    /// Procedural and cached 9-slice crisp Neo-Brutalist UI sprites generator.
    /// Enforces sharp 0px-4px corners and solid zero-blur offset shadows per DESIGN.md.
    /// </summary>
    public static class KaplaoUiSprites
    {
        public const string ResourcesThemeFolder = "UI/ModernTheme/";
        public const string AssetsThemeFolder = "Assets/Resources/UI/ModernTheme/";

        static readonly Dictionary<string, Sprite> SpriteCache = new();
        static readonly Dictionary<string, Texture2D> TextureCache = new();

        public static Sprite Rect(int radius = 2)
        {
            int r = Mathf.Clamp(radius, 0, 4);
            string key = $"rect_r{r}";
            if (TryGetCached(key, out Sprite cached)) return cached;

            string resName = r == 0 ? "rect_r0" : (r <= 2 ? "rect_r2" : "rounded_rect");
            Sprite res = Resources.Load<Sprite>(ResourcesThemeFolder + resName);
            if (res == null && r >= 3)
                res = Resources.Load<Sprite>(ResourcesThemeFolder + "rounded_rect");
            if (res != null)
            {
                SpriteCache[key] = res;
                return res;
            }

            const int size = 32;
            Texture2D tex = CreateSharpRectTexture(size, size, r);
            int pad = Mathf.Max(4, r + 4);
            Vector4 border = new Vector4(pad, pad, pad, pad);
            Sprite sprite = Sprite.Create(tex, new Rect(0, 0, size, size), new Vector2(0.5f, 0.5f), 100f, 0, SpriteMeshType.FullRect, border);
            sprite.name = $"KaplaoUi_Rect_r{r}";
            sprite.hideFlags = HideFlags.DontSave;
            TextureCache[key] = tex;
            SpriteCache[key] = sprite;
            return sprite;
        }

        public static Sprite RectBorder(int radius = 2, int thickness = 2)
        {
            int r = Mathf.Clamp(radius, 0, 4);
            int t = Mathf.Clamp(thickness, 1, 6);
            string key = $"rect_border_r{r}_t{t}";
            if (TryGetCached(key, out Sprite cached)) return cached;

            string resName = null;
            if (r == 0 && t == 1) resName = "border_r0_t1";
            else if (r == 0 && t == 2) resName = "border_r0_t2";
            else if (r <= 2 && t == 2) resName = "border_r2_t2";
            else if (r >= 3 && t == 2) resName = "rounded_border";
            else if (r >= 3 && t == 3) resName = "border_r4_t3";

            if (!string.IsNullOrEmpty(resName))
            {
                Sprite res = Resources.Load<Sprite>(ResourcesThemeFolder + resName);
                if (res != null)
                {
                    SpriteCache[key] = res;
                    return res;
                }
            }

            const int size = 32;
            Texture2D tex = CreateSharpBorderTexture(size, size, r, t);
            int pad = Mathf.Max(6, r + t + 4);
            Vector4 border = new Vector4(pad, pad, pad, pad);
            Sprite sprite = Sprite.Create(tex, new Rect(0, 0, size, size), new Vector2(0.5f, 0.5f), 100f, 0, SpriteMeshType.FullRect, border);
            sprite.name = $"KaplaoUi_RectBorder_r{r}_t{t}";
            sprite.hideFlags = HideFlags.DontSave;
            TextureCache[key] = tex;
            SpriteCache[key] = sprite;
            return sprite;
        }

        public static Sprite HardShadow(int radius = 2)
        {
            return Rect(radius);
        }

        public static Sprite RoundedRect(int radius = 2)
        {
            return Rect(radius);
        }

        public static Sprite RoundedBorder(int radius = 2, int thickness = 2)
        {
            return RectBorder(radius, thickness);
        }

        /// <summary>
        /// Deprecated by DESIGN.md (pills banned). Returns a sharp 2px rectangular sprite for backward compatibility.
        /// </summary>
        public static Sprite Pill()
        {
            return Rect(2);
        }

        /// <summary>
        /// Deprecated by DESIGN.md (soft blurred shadows banned). Returns a crisp zero-blur hard shadow sprite.
        /// </summary>
        public static Sprite SoftShadow(int radius = 4, int spread = 0)
        {
            return HardShadow(radius);
        }

        public static Sprite SwitchTrack()
        {
            const string key = "switch_track";
            if (TryGetCached(key, out Sprite cached)) return cached;

            Sprite res = Resources.Load<Sprite>(ResourcesThemeFolder + "switch_track");
            if (res != null)
            {
                SpriteCache[key] = res;
                return res;
            }

            const int width = 96;
            const int height = 48;
            Texture2D tex = CreateSharpRectTexture(width, height, 2);
            Vector4 border = new Vector4(8, 8, 8, 8);
            Sprite sprite = Sprite.Create(tex, new Rect(0, 0, width, height), new Vector2(0.5f, 0.5f), 100f, 0, SpriteMeshType.FullRect, border);
            sprite.name = "KaplaoUi_SwitchTrack";
            sprite.hideFlags = HideFlags.DontSave;
            TextureCache[key] = tex;
            SpriteCache[key] = sprite;
            return sprite;
        }

        public static Sprite TopGradientOverlay()
        {
            // Header glows are banned by DESIGN.md; return a 0-alpha 4x4 sprite if ever queried.
            const string key = "top_gradient_overlay_disabled";
            if (TryGetCached(key, out Sprite cached)) return cached;

            Texture2D tex = new Texture2D(4, 4, TextureFormat.RGBA32, false);
            tex.hideFlags = HideFlags.DontSave;
            Color[] pixels = new Color[16];
            tex.SetPixels(pixels);
            tex.Apply();
            TextureCache[key] = tex;

            Sprite sprite = Sprite.Create(tex, new Rect(0, 0, 4, 4), new Vector2(0.5f, 0.5f), 100f, 0, SpriteMeshType.FullRect);
            sprite.name = "KaplaoUi_TopGradientOverlay_None";
            sprite.hideFlags = HideFlags.DontSave;
            SpriteCache[key] = sprite;
            return sprite;
        }

        public static Sprite Circle()
        {
            const string key = "circle";
            if (TryGetCached(key, out Sprite cached)) return cached;

            Sprite res = Resources.Load<Sprite>(ResourcesThemeFolder + "circle");
            if (res != null)
            {
                SpriteCache[key] = res;
                return res;
            }

            const int size = 64;
            Texture2D tex = CreateCircleTexture(size, 29f);
            tex.hideFlags = HideFlags.DontSave;
            TextureCache[key] = tex;

            Sprite sprite = Sprite.Create(tex, new Rect(0, 0, size, size), new Vector2(0.5f, 0.5f), 100f, 0, SpriteMeshType.FullRect);
            sprite.name = "KaplaoUi_Circle";
            sprite.hideFlags = HideFlags.DontSave;
            SpriteCache[key] = sprite;
            return sprite;
        }

        public static Sprite Checkmark()
        {
            const string key = "checkmark";
            if (TryGetCached(key, out Sprite cached)) return cached;

            Sprite res = Resources.Load<Sprite>(ResourcesThemeFolder + "checkmark");
            if (res != null)
            {
                SpriteCache[key] = res;
                return res;
            }

            const int size = 48;
            Texture2D tex = CreateCheckmarkTexture(size);
            tex.hideFlags = HideFlags.DontSave;
            TextureCache[key] = tex;

            Sprite sprite = Sprite.Create(tex, new Rect(0, 0, size, size), new Vector2(0.5f, 0.5f), 100f, 0, SpriteMeshType.FullRect);
            sprite.name = "KaplaoUi_Checkmark";
            sprite.hideFlags = HideFlags.DontSave;
            SpriteCache[key] = sprite;
            return sprite;
        }

        public static Sprite Spinner()
        {
            const string key = "spinner";
            if (TryGetCached(key, out Sprite cached)) return cached;

            Sprite res = Resources.Load<Sprite>(ResourcesThemeFolder + "spinner");
            if (res != null)
            {
                SpriteCache[key] = res;
                return res;
            }

            const int size = 48;
            Texture2D tex = new Texture2D(size, size, TextureFormat.RGBA32, false);
            tex.filterMode = FilterMode.Bilinear;
            tex.wrapMode = TextureWrapMode.Clamp;
            tex.hideFlags = HideFlags.DontSave;

            Vector2 center = new Vector2((size - 1) * 0.5f, (size - 1) * 0.5f);
            const float outerR = 20f;
            const float innerR = 14f;
            const float midR = (outerR + innerR) * 0.5f;
            const float halfThick = (outerR - innerR) * 0.5f;

            Color[] pixels = new Color[size * size];
            for (int y = 0; y < size; y++)
            {
                for (int x = 0; x < size; x++)
                {
                    Vector2 pos = new Vector2(x, y) - center;
                    float r = pos.magnitude;
                    float ringDist = Mathf.Abs(r - midR);
                    float ringAlpha = Mathf.Clamp01(halfThick + 0.5f - ringDist);

                    float angle = Mathf.Atan2(pos.y, pos.x);
                    float normAngle = Mathf.Repeat((angle / (Mathf.PI * 2f)) + 0.25f, 1f);
                    float arcFactor = normAngle < 0.75f ? Mathf.Clamp01(normAngle / 0.70f) : 0f;

                    pixels[y * size + x] = new Color(1f, 1f, 1f, ringAlpha * arcFactor);
                }
            }

            tex.SetPixels(pixels);
            tex.Apply();
            TextureCache[key] = tex;

            Sprite sprite = Sprite.Create(tex, new Rect(0, 0, size, size), new Vector2(0.5f, 0.5f), 100f, 0, SpriteMeshType.FullRect);
            sprite.name = "KaplaoUi_Spinner";
            sprite.hideFlags = HideFlags.DontSave;
            SpriteCache[key] = sprite;
            return sprite;
        }

        public static Sprite ChevronDown()
        {
            const string key = "chevron_down";
            if (TryGetCached(key, out Sprite cached)) return cached;

            Sprite res = Resources.Load<Sprite>(ResourcesThemeFolder + "chevron_down");
            if (res != null)
            {
                SpriteCache[key] = res;
                return res;
            }

            const int size = 32;
            Texture2D tex = CreateChevronDownTexture(size);
            tex.hideFlags = HideFlags.DontSave;
            TextureCache[key] = tex;

            Sprite sprite = Sprite.Create(tex, new Rect(0, 0, size, size), new Vector2(0.5f, 0.5f), 100f, 0, SpriteMeshType.FullRect);
            sprite.name = "KaplaoUi_ChevronDown";
            sprite.hideFlags = HideFlags.DontSave;
            SpriteCache[key] = sprite;
            return sprite;
        }

        static bool TryGetCached(string key, out Sprite sprite)
        {
            if (SpriteCache.TryGetValue(key, out sprite) && sprite != null)
                return true;
            return false;
        }

        static Texture2D CreateSharpRectTexture(int width, int height, int radius)
        {
            Texture2D tex = new Texture2D(width, height, TextureFormat.RGBA32, false);
            tex.filterMode = radius == 0 ? FilterMode.Point : FilterMode.Bilinear;
            tex.wrapMode = TextureWrapMode.Clamp;
            tex.hideFlags = HideFlags.DontSave;

            Color[] pixels = new Color[width * height];
            if (radius <= 0)
            {
                for (int i = 0; i < pixels.Length; i++)
                    pixels[i] = Color.white;
            }
            else
            {
                float halfW = (width - 1) * 0.5f;
                float halfH = (height - 1) * 0.5f;
                float innerW = halfW - radius;
                float innerH = halfH - radius;

                for (int y = 0; y < height; y++)
                {
                    float dy = Mathf.Max(0f, Mathf.Abs(y - halfH) - innerH);
                    for (int x = 0; x < width; x++)
                    {
                        float dx = Mathf.Max(0f, Mathf.Abs(x - halfW) - innerW);
                        float d = Mathf.Sqrt(dx * dx + dy * dy);
                        float alpha = Mathf.Clamp01(radius + 0.5f - d);
                        pixels[y * width + x] = new Color(1f, 1f, 1f, alpha);
                    }
                }
            }

            tex.SetPixels(pixels);
            tex.Apply();
            return tex;
        }

        static Texture2D CreateSharpBorderTexture(int width, int height, int radius, int thickness)
        {
            Texture2D tex = new Texture2D(width, height, TextureFormat.RGBA32, false);
            tex.filterMode = radius == 0 ? FilterMode.Point : FilterMode.Bilinear;
            tex.wrapMode = TextureWrapMode.Clamp;
            tex.hideFlags = HideFlags.DontSave;

            Color[] pixels = new Color[width * height];
            if (radius <= 0)
            {
                for (int y = 0; y < height; y++)
                {
                    bool edgeY = y < thickness || y >= height - thickness;
                    for (int x = 0; x < width; x++)
                    {
                        bool edgeX = x < thickness || x >= width - thickness;
                        pixels[y * width + x] = (edgeX || edgeY) ? Color.white : new Color(1f, 1f, 1f, 0f);
                    }
                }
            }
            else
            {
                float halfCenterW = (width - 1) * 0.5f;
                float halfCenterH = (height - 1) * 0.5f;
                float halfExtentW = width * 0.5f - radius;
                float halfExtentH = height * 0.5f - radius;

                for (int y = 0; y < height; y++)
                {
                    float qy = Mathf.Abs(y - halfCenterH) - halfExtentH;
                    for (int x = 0; x < width; x++)
                    {
                        float qx = Mathf.Abs(x - halfCenterW) - halfExtentW;
                        float outDist = Mathf.Sqrt(Mathf.Max(qx, 0f) * Mathf.Max(qx, 0f) + Mathf.Max(qy, 0f) * Mathf.Max(qy, 0f));
                        float inDist = Mathf.Min(Mathf.Max(qx, qy), 0f);
                        float signedDist = outDist + inDist - radius;
                        float outerAlpha = Mathf.Clamp01(0.5f - signedDist);
                        float innerAlpha = Mathf.Clamp01(signedDist + thickness + 0.5f);
                        float alpha = outerAlpha * innerAlpha;
                        pixels[y * width + x] = new Color(1f, 1f, 1f, alpha);
                    }
                }
            }

            tex.SetPixels(pixels);
            tex.Apply();
            return tex;
        }

        static Texture2D CreateCircleTexture(int size, float radius)
        {
            Texture2D tex = new Texture2D(size, size, TextureFormat.RGBA32, false);
            tex.filterMode = FilterMode.Bilinear;
            tex.wrapMode = TextureWrapMode.Clamp;
            Vector2 center = new Vector2((size - 1) * 0.5f, (size - 1) * 0.5f);
            Color[] pixels = new Color[size * size];
            for (int y = 0; y < size; y++)
            {
                for (int x = 0; x < size; x++)
                {
                    float dist = Vector2.Distance(new Vector2(x, y), center);
                    float alpha = Mathf.Clamp01(radius + 0.5f - dist);
                    pixels[y * size + x] = new Color(1f, 1f, 1f, alpha);
                }
            }
            tex.SetPixels(pixels);
            tex.Apply();
            return tex;
        }

        static Texture2D CreateCheckmarkTexture(int size)
        {
            Texture2D tex = new Texture2D(size, size, TextureFormat.RGBA32, false);
            tex.filterMode = FilterMode.Bilinear;
            tex.wrapMode = TextureWrapMode.Clamp;
            Vector2 p0 = new Vector2(10f, 22f);
            Vector2 p1 = new Vector2(20f, 12f);
            Vector2 p2 = new Vector2(38f, 34f);
            const float strokeWidth = 4.0f;
            Color[] pixels = new Color[size * size];
            for (int y = 0; y < size; y++)
            {
                for (int x = 0; x < size; x++)
                {
                    Vector2 pt = new Vector2(x, y);
                    float d0 = DistanceToSegment(pt, p0, p1);
                    float d1 = DistanceToSegment(pt, p1, p2);
                    float minD = Mathf.Min(d0, d1);
                    float alpha = Mathf.Clamp01((strokeWidth * 0.5f + 0.5f) - minD);
                    pixels[y * size + x] = new Color(1f, 1f, 1f, alpha);
                }
            }
            tex.SetPixels(pixels);
            tex.Apply();
            return tex;
        }

        static Texture2D CreateChevronDownTexture(int size)
        {
            Texture2D tex = new Texture2D(size, size, TextureFormat.RGBA32, false);
            tex.filterMode = FilterMode.Bilinear;
            tex.wrapMode = TextureWrapMode.Clamp;
            Vector2 p0 = new Vector2(8f, 19f);
            Vector2 p1 = new Vector2(16f, 11f);
            Vector2 p2 = new Vector2(24f, 19f);
            const float strokeWidth = 2.6f;
            Color[] pixels = new Color[size * size];
            for (int y = 0; y < size; y++)
            {
                for (int x = 0; x < size; x++)
                {
                    Vector2 pt = new Vector2(x, y);
                    float d0 = DistanceToSegment(pt, p0, p1);
                    float d1 = DistanceToSegment(pt, p1, p2);
                    float minD = Mathf.Min(d0, d1);
                    float alpha = Mathf.Clamp01((strokeWidth * 0.5f + 0.5f) - minD);
                    pixels[y * size + x] = new Color(1f, 1f, 1f, alpha);
                }
            }
            tex.SetPixels(pixels);
            tex.Apply();
            return tex;
        }

        static float DistanceToSegment(Vector2 p, Vector2 a, Vector2 b)
        {
            Vector2 ab = b - a;
            float lenSq = ab.sqrMagnitude;
            if (lenSq < 0.0001f)
                return Vector2.Distance(p, a);

            float t = Mathf.Clamp01(Vector2.Dot(p - a, ab) / lenSq);
            Vector2 projection = a + t * ab;
            return Vector2.Distance(p, projection);
        }

        public static void ClearCache()
        {
            SpriteCache.Clear();
            TextureCache.Clear();
        }

#if UNITY_EDITOR
        /// <summary>
        /// Generates and exports Neo-Brutalist 9-slice textures to Assets/Resources/UI/ModernTheme/.
        /// </summary>
        public static void ExportSpritesToResources()
        {
            if (!Directory.Exists(AssetsThemeFolder))
                Directory.CreateDirectory(AssetsThemeFolder);

            // 1. Rectangles & Borders (persistent 9-slice PNG assets so scene serialization never drops sprites)
            SaveTextureAndImportSprite("rect_r0", CreateSharpRectTexture(32, 32, 0), new Vector4(6, 6, 6, 6), FilterMode.Point);
            SaveTextureAndImportSprite("rect_r2", CreateSharpRectTexture(32, 32, 2), new Vector4(8, 8, 8, 8), FilterMode.Bilinear);
            SaveTextureAndImportSprite("rounded_rect", CreateSharpRectTexture(32, 32, 4), new Vector4(8, 8, 8, 8), FilterMode.Bilinear);

            SaveTextureAndImportSprite("border_r0_t1", CreateSharpBorderTexture(32, 32, 0, 1), new Vector4(8, 8, 8, 8), FilterMode.Point);
            SaveTextureAndImportSprite("border_r0_t2", CreateSharpBorderTexture(32, 32, 0, 2), new Vector4(8, 8, 8, 8), FilterMode.Point);
            SaveTextureAndImportSprite("border_r2_t2", CreateSharpBorderTexture(32, 32, 2, 2), new Vector4(10, 10, 10, 10), FilterMode.Bilinear);
            SaveTextureAndImportSprite("rounded_border", CreateSharpBorderTexture(32, 32, 4, 2), new Vector4(10, 10, 10, 10), FilterMode.Bilinear);
            SaveTextureAndImportSprite("border_r4_t3", CreateSharpBorderTexture(32, 32, 4, 3), new Vector4(10, 10, 10, 10), FilterMode.Bilinear);

            // 3. pill.png -> sharp r=2 rect for backward compatibility
            SaveTextureAndImportSprite("pill", CreateSharpRectTexture(32, 32, 2), new Vector4(6, 6, 6, 6), FilterMode.Bilinear);

            // 4. soft_shadow.png -> solid zero-blur hard shadow r=4
            SaveTextureAndImportSprite("soft_shadow", CreateSharpRectTexture(32, 32, 4), new Vector4(8, 8, 8, 8), FilterMode.Bilinear);

            // 5. top_glow.png -> empty 4x4 transparent (header glows banned)
            Texture2D emptyTex = new Texture2D(4, 4, TextureFormat.RGBA32, false);
            emptyTex.SetPixels(new Color[16]);
            emptyTex.Apply();
            SaveTextureAndImportSprite("top_glow", emptyTex, Vector4.zero, FilterMode.Point);

            // 6. switch_track.png (size=96x48, r=2)
            SaveTextureAndImportSprite("switch_track", CreateSharpRectTexture(96, 48, 2), new Vector4(8, 8, 8, 8), FilterMode.Bilinear);

            // 7. circle.png
            SaveTextureAndImportSprite("circle", CreateCircleTexture(64, 29f), Vector4.zero, FilterMode.Bilinear);

            // 8. checkmark.png
            SaveTextureAndImportSprite("checkmark", CreateCheckmarkTexture(48), Vector4.zero, FilterMode.Bilinear);

            // 9. chevron_down.png
            SaveTextureAndImportSprite("chevron_down", CreateChevronDownTexture(32), Vector4.zero, FilterMode.Bilinear);

            AssetDatabase.Refresh();
            ClearCache();
            Debug.Log("[KaplaoUiSprites] Arcade Neo-Brutalism sprites exported successfully to " + AssetsThemeFolder);
        }

        static void SaveTextureAndImportSprite(string fileName, Texture2D texture, Vector4 border, FilterMode filterMode)
        {
            string path = Path.Combine(AssetsThemeFolder, fileName + ".png");
            byte[] bytes = texture.EncodeToPNG();
            File.WriteAllBytes(path, bytes);

            AssetDatabase.ImportAsset(path, ImportAssetOptions.ForceUpdate);
            TextureImporter importer = AssetImporter.GetAtPath(path) as TextureImporter;
            if (importer != null)
            {
                importer.textureType = TextureImporterType.Sprite;
                importer.spriteImportMode = SpriteImportMode.Single;
                importer.spriteBorder = border;
                importer.filterMode = filterMode;
                importer.wrapMode = TextureWrapMode.Clamp;
                importer.alphaIsTransparency = true;
                importer.textureCompression = TextureImporterCompression.Uncompressed;
                importer.SaveAndReimport();
            }
        }
#endif
    }
}
