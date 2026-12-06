using UnityEngine;
using UnityEngine.UI;
using KaplaoGames.UI.Theme;

namespace KaplaoGames.UI.Animation
{
    /// <summary>
    /// Snappy arcade switch toggle: moves knob and transitions track color (#2A2A32 <-> #22C55E).
    /// </summary>
    [DisallowMultipleComponent]
    [RequireComponent(typeof(Toggle))]
    [AddComponentMenu("Kaplao/UI/Toggle Switch Animator")]
    public class KaplaoUiToggleAnimator : MonoBehaviour
    {
        [SerializeField] RectTransform handle;
        [SerializeField] Graphic trackGraphic;
        [SerializeField] Graphic borderGraphic;
        [SerializeField] Graphic handleGraphic;
        [SerializeField] float offPosX = -11f;
        [SerializeField] float onPosX = 11f;
        [SerializeField] Color offColor = new Color(0x11 / 255f, 0x11 / 255f, 0x13 / 255f, 1f);
        [SerializeField] Color onColor = new Color(0x22 / 255f, 0xC5 / 255f, 0x5E / 255f, 1f);
        [SerializeField] Color offBorderColor = new Color(0x52 / 255f, 0x52 / 255f, 0x5E / 255f, 1f);
        [SerializeField] Color onBorderColor = Color.black;
        [SerializeField] Color offHandleColor = new Color(0x9E / 255f, 0x9E / 255f, 0xA8 / 255f, 1f);
        [SerializeField] Color onHandleColor = new Color(0x09 / 255f, 0x09 / 255f, 0x0B / 255f, 1f);
        [SerializeField] float duration = 0.12f;

        Toggle toggle;

        public void Configure(
            RectTransform handleRect,
            Graphic track,
            float offX,
            float onX,
            Graphic border = null,
            Graphic handleImg = null)
        {
            handle = handleRect;
            trackGraphic = track;
            if (border != null) borderGraphic = border;
            if (handleImg != null) handleGraphic = handleImg;
            offPosX = offX;
            onPosX = onX;
            offColor = KaplaoUiTheme.TokenBgVoid;
            onColor = KaplaoUiTheme.TokenAccentSuccess;
            offBorderColor = new Color32(0x52, 0x52, 0x5E, 0xFF);
            onBorderColor = KaplaoUiTheme.TokenInkBorder;
            offHandleColor = KaplaoUiTheme.TokenTextMuted;
            onHandleColor = KaplaoUiTheme.TokenTextOnAccent;
        }

        void Awake()
        {
            offColor = KaplaoUiTheme.TokenBgVoid;
            onColor = KaplaoUiTheme.TokenAccentSuccess;
            offBorderColor = new Color32(0x52, 0x52, 0x5E, 0xFF);
            onBorderColor = KaplaoUiTheme.TokenInkBorder;
            offHandleColor = KaplaoUiTheme.TokenTextMuted;
            onHandleColor = KaplaoUiTheme.TokenTextOnAccent;

            toggle = GetComponent<Toggle>();
            if (handle == null)
            {
                Transform h = transform.Find("Handle") ?? transform.Find("Background/Checkmark");
                if (h != null) handle = h as RectTransform;
            }

            if (trackGraphic == null)
            {
                Transform bg = transform.Find("Background");
                if (bg != null) trackGraphic = bg.GetComponent<Graphic>();
                if (trackGraphic == null) trackGraphic = GetComponent<Graphic>();
            }

            if (borderGraphic == null && trackGraphic != null)
            {
                Transform b = trackGraphic.transform.Find("UI_Border");
                if (b != null) borderGraphic = b.GetComponent<Graphic>();
            }

            if (handleGraphic == null && handle != null)
            {
                handleGraphic = handle.GetComponent<Graphic>();
            }
        }

        void OnEnable()
        {
            if (toggle != null)
            {
                toggle.onValueChanged.RemoveListener(OnValueChanged);
                toggle.onValueChanged.AddListener(OnValueChanged);
                Snap(toggle.isOn);
            }
        }

        void OnDisable()
        {
            if (toggle != null)
                toggle.onValueChanged.RemoveListener(OnValueChanged);

            if (handle != null)
                LeanTween.cancel(handle.gameObject);
            if (trackGraphic != null)
                LeanTween.cancel(trackGraphic.gameObject);
        }

        void OnValueChanged(bool isOn)
        {
            if (!gameObject.activeInHierarchy || !Application.isPlaying)
            {
                Snap(isOn);
                return;
            }

            float targetX = isOn ? onPosX : offPosX;
            Color targetCol = isOn ? onColor : offColor;

            if (handle != null)
            {
                LeanTween.cancel(handle.gameObject);
                Vector2 pos = handle.anchoredPosition;
                LeanTween.value(handle.gameObject, pos.x, targetX, duration)
                    .setIgnoreTimeScale(true)
                    .setEase(LeanTweenType.easeOutQuad)
                    .setOnUpdate((float x) =>
                    {
                        if (handle != null)
                            handle.anchoredPosition = new Vector2(x, handle.anchoredPosition.y);
                    });
            }

            if (trackGraphic != null)
            {
                LeanTween.cancel(trackGraphic.gameObject);
                Color startCol = trackGraphic.color;
                LeanTween.value(trackGraphic.gameObject, startCol, targetCol, duration)
                    .setIgnoreTimeScale(true)
                    .setEase(LeanTweenType.easeOutQuad)
                    .setOnUpdate((Color c) =>
                    {
                        if (trackGraphic != null)
                            trackGraphic.color = c;
                    });
            }

            if (borderGraphic != null)
                borderGraphic.color = isOn ? onBorderColor : offBorderColor;
            if (handleGraphic != null)
                handleGraphic.color = isOn ? onHandleColor : offHandleColor;
        }

        void Snap(bool isOn)
        {
            if (handle != null)
            {
                handle.anchoredPosition = new Vector2(isOn ? onPosX : offPosX, handle.anchoredPosition.y);
            }

            if (trackGraphic != null)
            {
                trackGraphic.color = isOn ? onColor : offColor;
            }

            if (borderGraphic != null)
                borderGraphic.color = isOn ? onBorderColor : offBorderColor;
            if (handleGraphic != null)
                handleGraphic.color = isOn ? onHandleColor : offHandleColor;
        }
    }
}
