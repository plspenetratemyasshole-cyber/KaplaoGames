using System;
using System.Collections;
using System.Text;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Networking;

namespace KaplaoGames.Shared
{
    [Serializable]
    public sealed class KaplaoDuelStatsDto
    {
        public int matchesPlayed;
        public int wins;
        public int losses;
        public int roundsWon;
        public int roundsLost;
        public int currentWinStreak;
        public int bestWinStreak;
        public float winratePercent;
    }

    [Serializable]
    public sealed class KaplaoDuelHistoryEntryDto
    {
        public string id = string.Empty;
        public string opponentNickname = string.Empty;
        public int myScore;
        public int opponentScore;
        public bool won;
        public string finishReason = string.Empty;
        public int roundsCount;
        public string createdAt = string.Empty;
    }

    [Serializable]
    public sealed class KaplaoDuelProfileResponse
    {
        public bool ok;
        public KaplaoDuelStatsDto stats = new KaplaoDuelStatsDto();
        public KaplaoDuelHistoryEntryDto[] recentMatches = Array.Empty<KaplaoDuelHistoryEntryDto>();
        public bool hostOnline;
        public int activeMapCount;
        public string error = string.Empty;
    }

    [Serializable]
    public sealed class KaplaoDuelQueueResponse
    {
        public bool ok;
        public string queueStatus = "idle"; // "idle" | "searching" | "matched"
        public string matchId = string.Empty;
        public string matchStatus = string.Empty; // "allocating" | "ready" | "in_progress" | "cancelled"
        public string hostIp = string.Empty;
        public int hostPort;
        public string opponentNickname = string.Empty;
        public string matchSecret = string.Empty;
        public int searchingCount;
        public bool hostOnline;
        public string error = string.Empty;
    }

    internal sealed class KaplaoDuelCoroutineHost : MonoBehaviour { }

    public static class KaplaoDuelService
    {
        static MonoBehaviour hostRunner;

        static MonoBehaviour EnsureHost()
        {
            if (hostRunner != null)
                return hostRunner;

            var go = new GameObject("KaplaoDuelCoroutineHost");
            UnityEngine.Object.DontDestroyOnLoad(go);
            hostRunner = go.AddComponent<KaplaoDuelCoroutineHost>();
            return hostRunner;
        }

        public static void FetchProfile(Action<KaplaoDuelProfileResponse> onSuccess, Action<string> onError)
        {
            EnsureHost().StartCoroutine(FetchProfileCoroutine(onSuccess, onError));
        }

        public static void SendQueueAction(string action, Action<KaplaoDuelQueueResponse> onSuccess, Action<string> onError)
        {
            EnsureHost().StartCoroutine(SendQueueActionCoroutine(action, onSuccess, onError));
        }

        static IEnumerator FetchProfileCoroutine(Action<KaplaoDuelProfileResponse> onSuccess, Action<string> onError)
        {
            if (!PlayerSession.IsLoggedIn || string.IsNullOrWhiteSpace(PlayerSession.AuthToken))
            {
                onError?.Invoke("Not signed in.");
                yield break;
            }

            if (Application.internetReachability == NetworkReachability.NotReachable)
            {
                onError?.Invoke("No internet connection.");
                yield break;
            }

            string requestToken = PlayerSession.AuthToken.Trim();
            string url = KaplaoEconomyService.ResolveWebsiteUrl() + "/api/duels/me";
            using (UnityWebRequest req = UnityWebRequest.Get(url))
            {
                req.SetRequestHeader("Authorization", "Bearer " + requestToken);
                req.SetRequestHeader("X-Kaplao-Auth-Token", requestToken);
                req.timeout = 12;
                yield return req.SendWebRequest();

                if (!PlayerSession.IsLoggedIn ||
                    !string.Equals(PlayerSession.AuthToken?.Trim(), requestToken, StringComparison.Ordinal))
                {
                    onError?.Invoke("Session changed.");
                    yield break;
                }

                string body = req.downloadHandler != null ? req.downloadHandler.text : string.Empty;
                if (req.result != UnityWebRequest.Result.Success)
                {
                    onError?.Invoke(ExtractError(body, req.error, req.responseCode));
                    yield break;
                }

                try
                {
                    KaplaoDuelProfileResponse resp = JsonConvert.DeserializeObject<KaplaoDuelProfileResponse>(body);
                    if (resp == null || !resp.ok)
                    {
                        onError?.Invoke(ExtractError(body, resp != null ? resp.error : "Invalid duel profile payload.", req.responseCode));
                        yield break;
                    }

                    if (resp.stats == null)
                        resp.stats = new KaplaoDuelStatsDto();
                    if (resp.recentMatches == null)
                        resp.recentMatches = Array.Empty<KaplaoDuelHistoryEntryDto>();

                    onSuccess?.Invoke(resp);
                }
                catch (Exception ex)
                {
                    onError?.Invoke(ex.Message);
                }
            }
        }

        static IEnumerator SendQueueActionCoroutine(string action, Action<KaplaoDuelQueueResponse> onSuccess, Action<string> onError)
        {
            if (!PlayerSession.IsLoggedIn || string.IsNullOrWhiteSpace(PlayerSession.AuthToken))
            {
                onError?.Invoke("Not signed in.");
                yield break;
            }

            if (Application.internetReachability == NetworkReachability.NotReachable)
            {
                onError?.Invoke("No internet connection.");
                yield break;
            }

            string requestToken = PlayerSession.AuthToken.Trim();
            string url = KaplaoEconomyService.ResolveWebsiteUrl() + "/api/duels/queue";
            var payload = new JObject
            {
                ["action"] = string.IsNullOrWhiteSpace(action) ? "poll" : action.Trim()
            };

            byte[] bytes = Encoding.UTF8.GetBytes(payload.ToString(Formatting.None));
            using (UnityWebRequest req = new UnityWebRequest(url, UnityWebRequest.kHttpVerbPOST))
            {
                req.uploadHandler = new UploadHandlerRaw(bytes);
                req.downloadHandler = new DownloadHandlerBuffer();
                req.SetRequestHeader("Content-Type", "application/json");
                req.SetRequestHeader("Authorization", "Bearer " + requestToken);
                req.SetRequestHeader("X-Kaplao-Auth-Token", requestToken);
                req.timeout = 12;
                yield return req.SendWebRequest();

                if (!PlayerSession.IsLoggedIn ||
                    !string.Equals(PlayerSession.AuthToken?.Trim(), requestToken, StringComparison.Ordinal))
                {
                    onError?.Invoke("Session changed.");
                    yield break;
                }

                string body = req.downloadHandler != null ? req.downloadHandler.text : string.Empty;
                if (req.result != UnityWebRequest.Result.Success)
                {
                    Debug.LogWarning($"[KaplaoDuelService] POST failed url={url} status={req.responseCode} error={req.error}");
                    onError?.Invoke(ExtractError(body, req.error, req.responseCode));
                    yield break;
                }

                try
                {
                    KaplaoDuelQueueResponse resp = JsonConvert.DeserializeObject<KaplaoDuelQueueResponse>(body);
                    if (resp == null || !resp.ok)
                    {
                        onError?.Invoke(ExtractError(body, resp != null ? resp.error : "Invalid duel queue payload.", req.responseCode));
                        yield break;
                    }

                    onSuccess?.Invoke(resp);
                }
                catch (Exception ex)
                {
                    onError?.Invoke(ex.Message);
                }
            }
        }

        static string ExtractError(string body, string fallback, long statusCode)
        {
            if (!string.IsNullOrWhiteSpace(body))
            {
                try
                {
                    var obj = JObject.Parse(body);
                    string err = obj["error"]?.ToString();
                    if (!string.IsNullOrWhiteSpace(err))
                        return err;
                }
                catch
                {
                    // Ignore JSON parse errors on error bodies.
                }
            }

            if (!string.IsNullOrWhiteSpace(fallback))
                return fallback;

            return $"HTTP {statusCode}";
        }
    }
}
