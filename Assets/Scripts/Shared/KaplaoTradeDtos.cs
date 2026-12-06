using System;

namespace KaplaoGames.Shared
{
    [Serializable]
    public sealed class KaplaoTradeItemSnapshot
    {
        public string id = string.Empty;
        public string itemId = string.Empty;
        public string itemType = string.Empty;
        public string targetKey = string.Empty;
        public string displayName = string.Empty;
        public string rarity = "common";
    }

    [Serializable]
    public sealed class KaplaoTradeStatePayload
    {
        public string tradeId = string.Empty;
        public string phase = "Negotiating"; // "Negotiating" | "Executing"
        public KaplaoTradeItemSnapshot[] myOfferedItems = Array.Empty<KaplaoTradeItemSnapshot>();
        public long myOfferedCoins;
        public bool myLocked;
        public bool myConfirmed;
        public KaplaoTradeItemSnapshot[] partnerOfferedItems = Array.Empty<KaplaoTradeItemSnapshot>();
        public long partnerOfferedCoins;
        public bool partnerLocked;
        public bool partnerConfirmed;
        public float confirmDelayRemainingSeconds;
    }

    [Serializable]
    public sealed class KaplaoTradeSessionOpenPayload
    {
        public string tradeId = string.Empty;
        public string partnerNickname = string.Empty;
        public long myBalance;
        public KaplaoTradeItemSnapshot[] myInventory = Array.Empty<KaplaoTradeItemSnapshot>();
        public KaplaoTradeStatePayload state = new KaplaoTradeStatePayload();
    }
}
