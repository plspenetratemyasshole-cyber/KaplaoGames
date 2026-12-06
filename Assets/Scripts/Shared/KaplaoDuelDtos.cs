using System;
using Newtonsoft.Json;
using UnityEngine;

namespace KaplaoGames.Shared
{
    [Serializable]
    public class KaplaoDuelMapEntry
    {
        public string id;
        public string title;
        public string description;
        public string rank;
        public int rankOrder;
        public string updatedAt;
    }

    [Serializable]
    public class KaplaoDuelRoundRecord
    {
        public int round;
        public string mapId;
        public string mapTitle;
        public string mapRank;
        public string pickerEmail;
        public string winnerEmail;
        public string winnerNickname;
        public float durationSec;
    }

    [Serializable]
    public class KaplaoDuelMatchStatePayload
    {
        public string matchId;
        public string phase;
        public int roundNumber;
        public int roundsToWin = 3;
        public string playerANickname;
        public string playerBNickname;
        public int scoreA;
        public int scoreB;
        public bool amIPlayerA;
        public bool isMyPickTurn;
        public string pickerNickname;
        public float phaseTimeRemaining;
        public string[] playedMapIds;
        public string currentMapId;
        public string currentMapTitle;
        public string currentMapRank;
        public bool serverMapReady;
        public bool myMapLoaded;
        public bool opponentMapLoaded;
        public float countdownSeconds;
        public float raceElapsedSeconds;
        public string lastRoundWinnerNickname;
        public float lastRoundDurationSec;
        public string matchWinnerNickname;
        public bool didIWin;
        public string finishReason;
    }

    [Serializable]
    internal class KaplaoDuelMapCatalogWrapper
    {
        public KaplaoDuelMapEntry[] maps;
    }

    public static class KaplaoDuelClientEvents
    {
        public static bool IsInDuelMatch { get; private set; }
        public static KaplaoDuelMapEntry[] CachedMapCatalog { get; private set; }
        public static KaplaoDuelMatchStatePayload LatestState { get; private set; }

        public static event Action<KaplaoDuelMapEntry[]> CatalogReceived;
        public static event Action<KaplaoDuelMatchStatePayload> StateUpdated;
        public static event Action<bool, string> FeedbackReceived;
        public static event Action DuelSessionReset;

        public static void NotifyCatalogReceived(string json)
        {
            if (string.IsNullOrEmpty(json))
                return;

            try
            {
                KaplaoDuelMapEntry[] maps = null;
                string trimmed = json.TrimStart();
                if (trimmed.StartsWith("["))
                {
                    maps = JsonConvert.DeserializeObject<KaplaoDuelMapEntry[]>(json);
                }
                else
                {
                    var wrapper = JsonConvert.DeserializeObject<KaplaoDuelMapCatalogWrapper>(json);
                    maps = wrapper?.maps;
                }

                CachedMapCatalog = maps ?? Array.Empty<KaplaoDuelMapEntry>();
                IsInDuelMatch = true;
                CatalogReceived?.Invoke(CachedMapCatalog);
            }
            catch (Exception ex)
            {
                Debug.LogWarning($"[KaplaoDuelClientEvents] Failed to parse map catalog: {ex.Message}");
            }
        }

        public static void NotifyStateUpdated(string json)
        {
            if (string.IsNullOrEmpty(json))
                return;

            try
            {
                var state = JsonConvert.DeserializeObject<KaplaoDuelMatchStatePayload>(json);
                if (state == null)
                    return;

                LatestState = state;
                IsInDuelMatch = true;
                StateUpdated?.Invoke(state);
            }
            catch (Exception ex)
            {
                Debug.LogWarning($"[KaplaoDuelClientEvents] Failed to parse match state: {ex.Message}");
            }
        }

        public static void NotifyFeedback(bool isError, string msg)
        {
            FeedbackReceived?.Invoke(isError, msg ?? string.Empty);
        }

        public static void Reset()
        {
            IsInDuelMatch = false;
            CachedMapCatalog = null;
            LatestState = null;
            DuelSessionReset?.Invoke();
        }
    }
}
