/* ==========================================================================
   ZERO-DEPENDENCY SUPABASE REALTIME PHOENIX WEBSOCKET CLIENT (TIER 2.5)
   ========================================================================== */

let cachedPvpConfig = null;

export async function fetchPvpConfig() {
  if (cachedPvpConfig && cachedPvpConfig.enabled) {
    return cachedPvpConfig;
  }
  try {
    const res = await fetch('/api/gazyava/pvp/config', { cache: 'no-store' });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok) {
      return { ok: false, enabled: false, reason: 'Сервер PvP недоступен' };
    }
    if (data.enabled) {
      cachedPvpConfig = data;
    }
    return data;
  } catch (err) {
    return { ok: false, enabled: false, reason: 'Ошибка сети при загрузке PvP-конфига' };
  }
}

export class RealtimeSocket {
  constructor() {
    this.ws = null;
    this.apiKey = '';
    this.refCounter = 1;
    this.heartbeatTimer = null;
    this.channels = new Map();
    this.closedIntentionally = false;
    this.onDisconnect = null;
  }

  nextRef() {
    const r = String(this.refCounter++);
    return r;
  }

  isOpen() {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  connect(wsUrl, apiKey) {
    this.close();
    this.closedIntentionally = false;
    this.apiKey = apiKey || '';

    return new Promise((resolve, reject) => {
      let settled = false;
      let timeoutId = null;

      try {
        this.ws = new WebSocket(wsUrl);
      } catch (err) {
        reject(err);
        return;
      }

      const fail = (err) => {
        if (settled) return;
        settled = true;
        if (timeoutId) clearTimeout(timeoutId);
        this.close();
        reject(err instanceof Error ? err : new Error(String(err || 'WebSocket connection failed')));
      };

      timeoutId = setTimeout(() => {
        fail(new Error('Таймаут подключения к PvP-серверу (8с)'));
      }, 8000);

      this.ws.onopen = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        this.startHeartbeat();
        resolve();
      };

      this.ws.onerror = () => {
        if (!settled) {
          fail(new Error('Ошибка WebSocket подключения'));
        }
      };

      this.ws.onclose = () => {
        this.stopHeartbeat();
        if (!settled) {
          fail(new Error('Соединение закрыто до открытия'));
          return;
        }
        if (!this.closedIntentionally && typeof this.onDisconnect === 'function') {
          this.onDisconnect();
        }
      };

      this.ws.onmessage = (evt) => {
        this.handleRawMessage(evt.data);
      };
    });
  }

  startHeartbeat() {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.isOpen()) {
        this.sendRaw({
          topic: 'phoenix',
          event: 'heartbeat',
          payload: {},
          ref: this.nextRef()
        });
      }
    }, 25000);
  }

  stopHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  sendRaw(obj) {
    if (!this.isOpen()) return false;
    try {
      this.ws.send(JSON.stringify(obj));
      return true;
    } catch (err) {
      return false;
    }
  }

  handleRawMessage(rawData) {
    let msg;
    try {
      msg = JSON.parse(rawData);
    } catch (err) {
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    const { topic, event, payload } = msg;
    const ch = this.channels.get(topic);
    if (!ch) return;

    if (event === 'presence_state') {
      ch.presenceMetas.clear();
      ch.presenceMap.clear();
      if (payload && typeof payload === 'object') {
        Object.entries(payload).forEach(([key, entry]) => {
          const metas = entry && Array.isArray(entry.metas) ? entry.metas : [];
          if (metas.length > 0) {
            ch.presenceMetas.set(key, metas);
            const latest = metas[metas.length - 1];
            ch.presenceMap.set(key, { ...latest, _presenceKey: key });
          }
        });
      }
      if (typeof ch.handlers.onPresence === 'function') {
        ch.handlers.onPresence(Array.from(ch.presenceMap.values()));
      }
      return;
    }

    if (event === 'presence_diff') {
      const leaves = (payload && payload.leaves) || {};
      const joins = (payload && payload.joins) || {};

      Object.entries(leaves).forEach(([key, entry]) => {
        const leaveMetas = entry && Array.isArray(entry.metas) ? entry.metas : [];
        const currentMetas = ch.presenceMetas.get(key) || [];
        if (leaveMetas.length === 0 || currentMetas.length === 0) {
          ch.presenceMetas.delete(key);
          ch.presenceMap.delete(key);
          return;
        }
        const leaveRefs = new Set(leaveMetas.map((m) => m.phx_ref).filter(Boolean));
        const remaining = currentMetas.filter((m) => !leaveRefs.has(m.phx_ref));
        if (remaining.length > 0) {
          ch.presenceMetas.set(key, remaining);
          ch.presenceMap.set(key, { ...remaining[remaining.length - 1], _presenceKey: key });
        } else {
          ch.presenceMetas.delete(key);
          ch.presenceMap.delete(key);
        }
      });

      Object.entries(joins).forEach(([key, entry]) => {
        const joinMetas = entry && Array.isArray(entry.metas) ? entry.metas : [];
        if (joinMetas.length > 0) {
          const existing = ch.presenceMetas.get(key) || [];
          const joinRefs = new Set(joinMetas.map((m) => m.phx_ref).filter(Boolean));
          const merged = existing.filter((m) => !joinRefs.has(m.phx_ref)).concat(joinMetas);
          ch.presenceMetas.set(key, merged);
          const latest = merged[merged.length - 1];
          ch.presenceMap.set(key, { ...latest, _presenceKey: key });
        }
      });

      if (typeof ch.handlers.onPresence === 'function') {
        ch.handlers.onPresence(Array.from(ch.presenceMap.values()));
      }
      return;
    }

    if (event === 'broadcast') {
      if (payload && payload.event === 'pvp_msg') {
        if (typeof ch.handlers.onMessage === 'function') {
          ch.handlers.onMessage(payload.payload);
        }
      }
      return;
    }

    if (event === 'phx_reply') {
      if (msg.ref === ch.joinRef) {
        if (payload && payload.status === 'error' && typeof ch.handlers.onError === 'function') {
          ch.handlers.onError(payload.response);
        } else if (payload && payload.status === 'ok') {
          ch.joined = true;
          if (typeof ch.handlers.onJoin === 'function') {
            ch.handlers.onJoin(payload.response);
          }
        }
      }
    }
  }

  joinChannel(topic, presenceKey, handlers = {}) {
    if (this.channels.has(topic)) {
      const old = this.channels.get(topic);
      this.sendRaw({ topic, event: 'phx_leave', payload: {}, ref: this.nextRef() });
      this.channels.delete(topic);
      if (old) {
        old.presenceMap.clear();
        old.presenceMetas.clear();
      }
    }

    const joinRef = this.nextRef();
    const entry = {
      topic,
      presenceKey,
      joinRef,
      joined: false,
      handlers,
      presenceMap: new Map(),
      presenceMetas: new Map()
    };
    this.channels.set(topic, entry);

    const joinPayload = {
      config: {
        broadcast: { ack: false, self: false },
        presence: { key: presenceKey },
        postgres_changes: [],
        private: false
      }
    };
    if (typeof this.apiKey === 'string' && this.apiKey.split('.').length === 3) {
      joinPayload.access_token = this.apiKey;
    }

    this.sendRaw({
      topic,
      event: 'phx_join',
      payload: joinPayload,
      ref: joinRef
    });

    const socketRef = this;
    return {
      topic,
      track(meta) {
        return socketRef.sendRaw({
          topic,
          event: 'presence',
          payload: {
            type: 'presence',
            event: 'track',
            payload: meta
          },
          ref: socketRef.nextRef()
        });
      },
      broadcast(data) {
        return socketRef.sendRaw({
          topic,
          event: 'broadcast',
          payload: {
            type: 'broadcast',
            event: 'pvp_msg',
            payload: data
          },
          ref: socketRef.nextRef()
        });
      },
      leave() {
        socketRef.sendRaw({
          topic,
          event: 'phx_leave',
          payload: {},
          ref: socketRef.nextRef()
        });
        socketRef.channels.delete(topic);
        entry.presenceMap.clear();
        entry.presenceMetas.clear();
      }
    };
  }

  close() {
    this.closedIntentionally = true;
    this.stopHeartbeat();
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          for (const topic of this.channels.keys()) {
            this.sendRaw({ topic, event: 'phx_leave', payload: {}, ref: this.nextRef() });
          }
        }
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch (err) {}
      this.ws = null;
    }
    this.channels.clear();
  }
}
