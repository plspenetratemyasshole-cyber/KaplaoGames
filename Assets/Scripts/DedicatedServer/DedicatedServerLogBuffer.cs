using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEngine;

namespace KaplaoGames.DedicatedServer
{
    [Serializable]
    public sealed class DedicatedServerLogEntry
    {
        public long id;
        public string timestampUtc;
        public string level;
        public string message;
        public string stackTrace;
    }

    public static class DedicatedServerLogBuffer
    {
        public const int MaxEntries = 1000;

        static readonly object SyncLock = new object();
        static readonly DedicatedServerLogEntry[] Ring = new DedicatedServerLogEntry[MaxEntries];
        static int head;
        static int count;
        static long nextId = 1;

        static bool initialized;
        static bool mirrorToConsole;
        static bool writeToFile;
        static string logsDirectory = string.Empty;

        [ThreadStatic]
        static bool isHandlingLog;

        public static long LatestId
        {
            get
            {
                lock (SyncLock)
                {
                    return nextId - 1;
                }
            }
        }

        public static void Initialize(bool enableConsoleMirror, bool enableFileLogging = true, string customLogsDir = null)
        {
            lock (SyncLock)
            {
                mirrorToConsole = enableConsoleMirror;
                writeToFile = enableFileLogging;
                logsDirectory = !string.IsNullOrWhiteSpace(customLogsDir)
                    ? customLogsDir
                    : Path.Combine(DedicatedServerConfig.RuntimeDirectory, "logs");

                if (writeToFile)
                {
                    try
                    {
                        Directory.CreateDirectory(logsDirectory);
                    }
                    catch
                    {
                        writeToFile = false;
                    }
                }

                if (!initialized)
                {
                    Application.logMessageReceivedThreaded += OnUnityLogMessageReceivedThreaded;
                    initialized = true;
                }
            }
        }

        public static void Shutdown()
        {
            lock (SyncLock)
            {
                if (!initialized)
                    return;

                Application.logMessageReceivedThreaded -= OnUnityLogMessageReceivedThreaded;
                initialized = false;
            }
        }

        public static void Clear()
        {
            lock (SyncLock)
            {
                Array.Clear(Ring, 0, Ring.Length);
                head = 0;
                count = 0;
            }
        }

        public static void LogInfo(string message) => AppendCustom("INFO", message, null);
        public static void LogWarn(string message) => AppendCustom("WARN", message, null);
        public static void LogError(string message, string stackTrace = null) => AppendCustom("ERROR", message, stackTrace);
        public static void LogNet(string message) => AppendCustom("NET", message, null);
        public static void LogChat(string sender, string message) => AppendCustom("CHAT", $"{sender}: {message}", null);
        public static void LogCmd(string message) => AppendCustom("CMD", message, null);

        static void OnUnityLogMessageReceivedThreaded(string condition, string stackTrace, LogType type)
        {
            if (isHandlingLog)
                return;

            string level;
            string cleanMessage = condition ?? string.Empty;

            switch (type)
            {
                case LogType.Error:
                case LogType.Assert:
                case LogType.Exception:
                    level = "ERROR";
                    break;
                case LogType.Warning:
                    level = "WARN";
                    break;
                default:
                    if (cleanMessage.StartsWith("[NET] ", StringComparison.OrdinalIgnoreCase))
                    {
                        level = "NET";
                        cleanMessage = cleanMessage.Substring(6);
                    }
                    else if (cleanMessage.StartsWith("[CHAT] ", StringComparison.OrdinalIgnoreCase))
                    {
                        level = "CHAT";
                        cleanMessage = cleanMessage.Substring(7);
                    }
                    else if (cleanMessage.StartsWith("[CMD] ", StringComparison.OrdinalIgnoreCase))
                    {
                        level = "CMD";
                        cleanMessage = cleanMessage.Substring(6);
                    }
                    else
                    {
                        level = "INFO";
                    }
                    break;
            }

            AppendCustom(level, cleanMessage, level == "ERROR" ? stackTrace : null);
        }

        static void AppendCustom(string level, string message, string stackTrace)
        {
            if (isHandlingLog)
                return;

            isHandlingLog = true;
            try
            {
                DateTime nowUtc = DateTime.UtcNow;
                DateTime nowLocal = DateTime.Now;
                string normalizedLevel = string.IsNullOrWhiteSpace(level) ? "INFO" : level.Trim().ToUpperInvariant();
                string normalizedMessage = message ?? string.Empty;
                string normalizedStack = normalizedLevel == "ERROR" && !string.IsNullOrWhiteSpace(stackTrace)
                    ? stackTrace.Trim()
                    : string.Empty;

                var entry = new DedicatedServerLogEntry
                {
                    timestampUtc = nowUtc.ToString("O"),
                    level = normalizedLevel,
                    message = normalizedMessage,
                    stackTrace = normalizedStack
                };

                string consoleLine = $"[{nowLocal:HH:mm:ss}] [{normalizedLevel}] {normalizedMessage}";
                bool shouldConsole;
                bool shouldFile;
                string dir;

                lock (SyncLock)
                {
                    entry.id = nextId++;
                    Ring[head] = entry;
                    head = (head + 1) % MaxEntries;
                    if (count < MaxEntries)
                        count++;

                    shouldConsole = mirrorToConsole;
                    shouldFile = writeToFile;
                    dir = logsDirectory;
                }

                if (shouldConsole)
                {
                    try
                    {
                        Console.WriteLine(consoleLine);
                        if (!string.IsNullOrEmpty(normalizedStack))
                            Console.WriteLine(normalizedStack);
                    }
                    catch
                    {
                        // Ignore stdout errors when detached.
                    }
                }

                if (shouldFile && !string.IsNullOrEmpty(dir))
                {
                    try
                    {
                        string fileName = $"server_{nowUtc:yyyy-MM-dd}.log";
                        string filePath = Path.Combine(dir, fileName);
                        string lineToWrite = string.IsNullOrEmpty(normalizedStack)
                            ? consoleLine + Environment.NewLine
                            : consoleLine + Environment.NewLine + normalizedStack + Environment.NewLine;

                        lock (SyncLock)
                        {
                            File.AppendAllText(filePath, lineToWrite, Encoding.UTF8);
                        }
                    }
                    catch
                    {
                        // Never crash on log file write failure.
                    }
                }
            }
            finally
            {
                isHandlingLog = false;
            }
        }

        public static List<DedicatedServerLogEntry> GetEntriesSince(long afterId, int limit = 200)
        {
            lock (SyncLock)
            {
                var result = new List<DedicatedServerLogEntry>();
                if (count == 0)
                    return result;

                int startIdx = (head - count + MaxEntries) % MaxEntries;

                if (afterId <= 0)
                {
                    int take = limit > 0 ? Math.Min(limit, count) : count;
                    int skip = count - take;
                    for (int i = skip; i < count; i++)
                    {
                        int idx = (startIdx + i) % MaxEntries;
                        if (Ring[idx] != null)
                            result.Add(Ring[idx]);
                    }
                    return result;
                }

                for (int i = 0; i < count; i++)
                {
                    int idx = (startIdx + i) % MaxEntries;
                    DedicatedServerLogEntry entry = Ring[idx];
                    if (entry == null || entry.id <= afterId)
                        continue;

                    result.Add(entry);
                    if (limit > 0 && result.Count >= limit)
                        break;
                }

                return result;
            }
        }
    }
}
