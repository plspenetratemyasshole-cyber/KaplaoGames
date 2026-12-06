using TMPro;
using UnityEngine;
using UnityEngine.UI;
using KaplaoGames.UI.Theme;

namespace KaplaoGames.UI.Animation
{
    /// <summary>
    /// Live value label for settings sliders showing percentage (e.g. "60%").
    /// </summary>
    [DisallowMultipleComponent]
    [RequireComponent(typeof(Slider))]
    [AddComponentMenu("Kaplao/UI/Slider Value Badge")]
    public class KaplaoSliderValueBadge : MonoBehaviour
    {
        [SerializeField] TextMeshProUGUI badgeLabel;
        [SerializeField] float offsetX = 16f;

        Slider slider;
        RectTransform badgeRect;
        float lastValue = -999f;

        void Awake()
        {
            slider = GetComponent<Slider>();
            EnsureBadge();
        }

        void OnEnable()
        {
            if (slider == null)
                slider = GetComponent<Slider>();

            EnsureBadge();

            if (slider != null)
            {
                slider.onValueChanged.RemoveListener(OnValueChanged);
                slider.onValueChanged.AddListener(OnValueChanged);
                lastValue = slider.value;
                UpdateText(slider.value, punch: false);
            }
        }

        void Update()
        {
            if (slider != null && !Mathf.Approximately(slider.value, lastValue))
            {
                lastValue = slider.value;
                UpdateText(slider.value, punch: false);
            }
        }

        public void Refresh()
        {
            if (slider != null)
            {
                lastValue = slider.value;
                UpdateText(slider.value, punch: false);
            }
        }

        void OnDisable()
        {
            if (slider != null)
                slider.onValueChanged.RemoveListener(OnValueChanged);
        }

        public void EnsureBadge()
        {
            if (badgeLabel == null)
            {
                Transform existing = transform.Find("ValueBadge");
                GameObject badgeGo;
                if (existing != null)
                {
                    badgeGo = existing.gameObject;
                }
                else
                {
                    badgeGo = new GameObject("ValueBadge", typeof(RectTransform), typeof(TextMeshProUGUI));
                    badgeGo.transform.SetParent(transform, false);
                }

                badgeRect = badgeGo.GetComponent<RectTransform>();
                badgeRect.anchorMin = new Vector2(1f, 0.5f);
                badgeRect.anchorMax = new Vector2(1f, 0.5f);
                badgeRect.pivot = new Vector2(0f, 0.5f);
                badgeRect.anchoredPosition = new Vector2(offsetX, 0f);
                badgeRect.sizeDelta = new Vector2(52f, 24f);

                badgeLabel = badgeGo.GetComponent<TextMeshProUGUI>();
            }
            else
            {
                badgeRect = badgeLabel.GetComponent<RectTransform>();
            }

            badgeLabel.fontSize = 14f;
            badgeLabel.fontStyle = FontStyles.Bold;
            badgeLabel.color = KaplaoUiTheme.TokenAccentPrimary; // #FFE600
            badgeLabel.alignment = TextAlignmentOptions.MidlineLeft;
            badgeLabel.raycastTarget = false;
        }

        void OnValueChanged(float value)
        {
            UpdateText(value, punch: true);
        }

        void UpdateText(float value, bool punch)
        {
            if (badgeLabel == null)
                EnsureBadge();

            if (badgeLabel != null)
            {
                int pct = Mathf.Clamp(Mathf.RoundToInt(value * 100f), 0, 100);
                badgeLabel.text = $"{pct}%";

                if (punch && Application.isPlaying && badgeRect != null)
                {
                    LeanTween.cancel(badgeRect.gameObject);
                    badgeRect.localScale = Vector3.one * 1.12f;
                    LeanTween.scale(badgeRect.gameObject, Vector3.one, 0.12f)
                        .setIgnoreTimeScale(true)
                        .setEase(LeanTweenType.easeOutQuad);
                }
            }
        }
    }
}
