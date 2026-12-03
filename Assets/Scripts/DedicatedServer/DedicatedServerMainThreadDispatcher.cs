using System;
using System.Collections.Concurrent;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;

namespace KaplaoGames.DedicatedServer
{
    [DisallowMultipleComponent]
    public sealed class DedicatedServerMainThreadDispatcher : MonoBehaviour
    {
        public static DedicatedServerMainThreadDispatcher Instance { get; private set; }

        readonly ConcurrentQueue<Action> queue = new ConcurrentQueue<Action>();
        int mainThreadId;
        volatile bool isShuttingDown;

        public bool IsMainThread => Thread.CurrentThread.ManagedThreadId == mainThreadId;
        public bool IsShuttingDown => isShuttingDown;

        void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(this);
                return;
            }

            Instance = this;
            mainThreadId = Thread.CurrentThread.ManagedThreadId;
            isShuttingDown = false;
        }

        void OnApplicationQuit()
        {
            isShuttingDown = true;
            DrainQueueOnShutdown();
        }

        void OnDestroy()
        {
            isShuttingDown = true;
            DrainQueueOnShutdown();
            if (Instance == this)
                Instance = null;
        }

        void Update()
        {
            if (isShuttingDown)
                return;

            while (queue.TryDequeue(out Action action))
            {
                if (action == null)
                    continue;

                try
                {
                    action.Invoke();
                }
                catch (Exception ex)
                {
                    Debug.LogException(ex);
                }
            }
        }

        public void RunOnMainThread(Action action)
        {
            if (action == null || isShuttingDown)
                return;

            if (IsMainThread)
            {
                try
                {
                    action.Invoke();
                }
                catch (Exception ex)
                {
                    Debug.LogException(ex);
                }
                return;
            }

            queue.Enqueue(action);
        }

        public Task RunOnMainThreadAsync(Action action, int timeoutMs = 10000)
        {
            if (action == null)
                return Task.CompletedTask;

            return RunOnMainThreadAsync<object>(() =>
            {
                action();
                return null;
            }, timeoutMs);
        }

        public Task<T> RunOnMainThreadAsync<T>(Func<T> func, int timeoutMs = 10000)
        {
            if (func == null)
                throw new ArgumentNullException(nameof(func));

            if (isShuttingDown || !Application.isPlaying)
                return Task.FromException<T>(new OperationCanceledException("Server is shutting down."));

            if (IsMainThread)
            {
                try
                {
                    return Task.FromResult(func());
                }
                catch (Exception ex)
                {
                    return Task.FromException<T>(ex);
                }
            }

            var tcs = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
            Timer timeoutTimer = null;

            if (timeoutMs > 0)
            {
                timeoutTimer = new Timer(_ =>
                {
                    tcs.TrySetException(new TimeoutException("Main thread dispatch timed out."));
                }, null, timeoutMs, Timeout.Infinite);
            }

            queue.Enqueue(() =>
            {
                try
                {
                    if (isShuttingDown)
                    {
                        tcs.TrySetCanceled();
                        return;
                    }

                    T result = func();
                    tcs.TrySetResult(result);
                }
                catch (Exception ex)
                {
                    tcs.TrySetException(ex);
                }
                finally
                {
                    timeoutTimer?.Dispose();
                }
            });

            if (isShuttingDown)
            {
                timeoutTimer?.Dispose();
                tcs.TrySetCanceled();
            }

            return tcs.Task;
        }

        void DrainQueueOnShutdown()
        {
            while (queue.TryDequeue(out Action action))
            {
                try
                {
                    action?.Invoke();
                }
                catch
                {
                    // Ignore errors during shutdown drain.
                }
            }
        }
    }
}
