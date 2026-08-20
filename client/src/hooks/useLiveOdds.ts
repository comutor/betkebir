import { useCallback, useEffect, useRef, useState } from 'react';

export interface LiveOddsUpdate {
  externalEventId: string;
  sport: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
  commenceTime: string;
  marketType: string;
  outcomes: { name: string; price: number }[];
  snapshotId?: number;
  createdAt?: string;
}

interface UseLiveOddsOptions {
  /** Called for every odds update (WebSocket push or polled refresh). */
  onUpdate?: (update: LiveOddsUpdate) => void;
  /** Polling endpoint used when the socket is down. Default: /api/odds/latest */
  pollUrl?: string;
  /** Poll interval while disconnected (ms). Default 30s. */
  pollIntervalMs?: number;
  enabled?: boolean;
}

/**
 * Subscribes to live odds via WebSocket (/ws/odds) with automatic
 * reconnection, and falls back to interval polling while the socket is down.
 * Returns the latest odds per event+market plus the connection state.
 */
export function useLiveOdds({
  onUpdate,
  pollUrl = '/api/odds/latest',
  pollIntervalMs = 30000,
  enabled = true,
}: UseLiveOddsOptions = {}) {
  const [connected, setConnected] = useState(false);
  const [oddsByEvent, setOddsByEvent] = useState<Map<string, LiveOddsUpdate>>(new Map());
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout>>();
  const pollTimer = useRef<ReturnType<typeof setInterval>>();
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;

  const applyUpdate = useCallback((update: LiveOddsUpdate) => {
    setOddsByEvent(prev => {
      const next = new Map(prev);
      next.set(`${update.externalEventId}:${update.marketType}`, update);
      return next;
    });
    onUpdateRef.current?.(update);
  }, []);

  useEffect(() => {
    if (!enabled) return;

    let disposed = false;

    const startPolling = () => {
      if (pollTimer.current) return;
      const poll = async () => {
        try {
          const res = await fetch(pollUrl, { credentials: 'include' });
          if (!res.ok) return;
          const body = await res.json();
          const snapshots = Array.isArray(body?.snapshots) ? body.snapshots : [];
          for (const snap of snapshots) {
            if (snap?.externalEventId && Array.isArray(snap?.outcomes)) {
              applyUpdate({
                externalEventId: snap.externalEventId,
                sport: snap.sport,
                league: snap.league ?? '',
                homeTeam: snap.homeTeam ?? '',
                awayTeam: snap.awayTeam ?? '',
                commenceTime: snap.commenceTime ?? '',
                marketType: snap.marketType,
                outcomes: snap.outcomes,
                snapshotId: snap.id,
                createdAt: snap.createdAt,
              });
            }
          }
        } catch {
          /* offline — keep trying */
        }
      };
      poll();
      pollTimer.current = setInterval(poll, pollIntervalMs);
    };

    const stopPolling = () => {
      if (pollTimer.current) {
        clearInterval(pollTimer.current);
        pollTimer.current = undefined;
      }
    };

    const connect = () => {
      if (disposed) return;
      try {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${protocol}//${window.location.host}/ws/odds`);
        wsRef.current = ws;

        ws.onopen = () => {
          setConnected(true);
          stopPolling();
        };

        ws.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data);
            if (message.type === 'oddsUpdate' && message.data) {
              applyUpdate(message.data as LiveOddsUpdate);
            }
          } catch {
            /* ignore malformed frames */
          }
        };

        const onDrop = () => {
          setConnected(false);
          wsRef.current = null;
          startPolling(); // fallback while the socket is down
          if (!disposed) {
            reconnectTimer.current = setTimeout(connect, 5000);
          }
        };

        ws.onclose = onDrop;
        ws.onerror = () => ws.close();
      } catch {
        startPolling();
        reconnectTimer.current = setTimeout(connect, 5000);
      }
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      stopPolling();
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [enabled, pollUrl, pollIntervalMs, applyUpdate]);

  return { connected, oddsByEvent };
}
