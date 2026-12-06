using Mirror;
using TMPro;
using UnityEngine;
using UnityEngine.UI;
using KaplaoGames.UI.Theme;

namespace KaplaoGames.UI
{
    /// <summary>
    /// Network & performance HUD displaying smoothed FPS and round-trip ping time
    /// styled in Arcade Neo-Brutalism (DESIGN.md).
    /// </summary>
    [DisallowMultipleComponent]
    [AddComponentMenu("Kaplao/UI/Network Ping Display")]
    public class NetworkPingDisplay : MonoBehaviour
    {
        [SerializeField] TextMeshProUGUI pingLabel;
        [SerializeField] float refreshInterval = 0.25f;

        float nextRefreshTime;
        int frameCount;
        float timeAccumulator;
        int currentFps = 60;

        void Awake()
        {
            EnsureLabel();
        }

        void Update()
        {
            frameCount++;
            timeAccumulator += Time.unscaledDeltaTime;

            if (Time.unscaledTime < nextRefreshTime)
                return;

            if (timeAccumulator > 0f)
            {
                currentFps = Mathf.RoundToInt(frameCount / timeAccumulator);
            }
            frameCount = 0;
            timeAccumulator = 0f;
            nextRefreshTime = Time.unscaledTime + refreshInterval;

            if (pingLabel != null)
                pingLabel.text = BuildPerfText(currentFps);
        }

        static string BuildPerfText(int fps)
        {
            string fpsColor = fps >= 50 ? "#22C55E" : (fps >= 30 ? "#FFE600" : "#FF3B30");
            string fpsPart = $"<color=#FAF9F6>FPS</color> <color={fpsColor}>{fps}</color>  <color=#2E2E36>|</color>  <color=#FAF9F6>PING</color>";

            if (!NetworkClient.active || !NetworkClient.isConnected)
                return $"{fpsPart} <color=#9E9EA8>--</color>";

            double rttSeconds = NetworkTime.rtt;
            if (rttSeconds <= 0.0 || double.IsNaN(rttSeconds) || double.IsInfinity(rttSeconds))
                return $"{fpsPart} <color=#9E9EA8>--</color>";

            int pingMs = Mathf.Max(0, Mathf.RoundToInt((float)(rttSeconds * 1000.0)));
            string pingColor = pingMs < 80 ? "#22C55E" : (pingMs < 160 ? "#FFE600" : "#FF3B30");
            return $"{fpsPart} <color={pingColor}>{pingMs}ms</color>";
        }

        public void RebuildPill()
        {
            EnsureLabel();
        }

        public void EnsureLabel()
        {
            Canvas canvas = GetComponent<Canvas>();
            if (canvas == null)
                canvas = GetComponentInParent<Canvas>();
            if (canvas == null)
                canvas = FindFirstObjectByType<Canvas>();
            if (canvas == null)
                return;

            Transform root = canvas.transform.Find("NetworkPingDisplay");
            if (root == null)
            {
                var rootObject = new GameObject("NetworkPingDisplay", typeof(RectTransform));
                rootObject.transform.SetParent(canvas.transform, false);
                root = rootObject.transform;
            }

            RectTransform rootRect = root.GetComponent<RectTransform>();
            if (rootRect != null)
            {
                rootRect.anchorMin = new Vector2(1f, 1f);
                rootRect.anchorMax = new Vector2(1f, 1f);
                rootRect.pivot = new Vector2(1f, 1f);
                rootRect.anchoredPosition = new Vector2(-16f, -14f);
                rootRect.sizeDelta = new Vector2(236f, 34f);
            }

            Image bg = root.GetComponent<Image>();
            if (bg == null)
                bg = root.gameObject.AddComponent<Image>();
            bg.sprite = KaplaoUiSprites.Rect(2);
            bg.type = Image.Type.Sliced;
            bg.color = KaplaoUiTheme.TokenSurfacePanel;
            bg.raycastTarget = false;

            KaplaoUiStyler.EnsureChildBorder(root, 2, 2, KaplaoUiTheme.TokenInkBorder);
            KaplaoUiStyler.EnsureHardShadow(root.gameObject, new Vector2(4f, -4f), KaplaoUiTheme.TokenInkBorder);

            Transform labelTransform = root.Find("PingLabel");
            GameObject labelObject;
            if (labelTransform == null)
            {
                labelObject = new GameObject("PingLabel", typeof(RectTransform));
                labelObject.transform.SetParent(root, false);
            }
            else
            {
                labelObject = labelTransform.gameObject;
            }

            labelObject.transform.SetAsLastSibling();

            RectTransform labelRect = labelObject.GetComponent<RectTransform>();
            labelRect.anchorMin = Vector2.zero;
            labelRect.anchorMax = Vector2.one;
            labelRect.offsetMin = new Vector2(10f, 0f);
            labelRect.offsetMax = new Vector2(-10f, 0f);

            pingLabel = labelObject.GetComponent<TextMeshProUGUI>();
            if (pingLabel == null)
                pingLabel = labelObject.AddComponent<TextMeshProUGUI>();

            pingLabel.alignment = TextAlignmentOptions.Center;
            pingLabel.fontSize = 14f;
            pingLabel.fontStyle = FontStyles.Bold;
            pingLabel.color = KaplaoUiTheme.TokenTextPrimary;
            pingLabel.raycastTarget = false;
            pingLabel.textWrappingMode = TextWrappingModes.NoWrap;

            Shadow oldShadow = labelObject.GetComponent<Shadow>();
            if (oldShadow != null)
            {
                if (Application.isPlaying) Destroy(oldShadow);
                else DestroyImmediate(oldShadow);
            }

            pingLabel.text = "<color=#FAF9F6>FPS</color> <color=#22C55E>60</color>";
        }
    }
}
