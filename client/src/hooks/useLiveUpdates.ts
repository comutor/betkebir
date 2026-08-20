import { useEffect, useRef, useState } from 'react';

export interface ScoreUpdate {
  eventId: number;
  externalEventId: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  status: string;
  currentTime: string;
  league: string;
}

export interface OddsUpdate {
  eventId: number;
  externalEventId: string;
  sport: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
  commenceTime: string;
  marketType: string;
  outcomes: { name: string; price: number }[];
}

interface UseLiveUpdatesOptions {
  onScoreUpdate?: (update: ScoreUpdate) => void;
  onOddsUpdate?: (update: OddsUpdate) => void;
  enabled?: boolean;
}

/**
 * Subscribes to /ws/live-updates for instant score AND odds pushes, with
 * automatic reconnection. While the socket is down, callers should rely on
 * their normal HTTP polling (e.g. react-query refetchInterval).
 */
export function useLiveUpdates({
  onScoreUpdate,
  onOddsUpdate,
  enabled = true,
}: UseLiveUpdatesOptions = {}) {
  const [connected, setConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout>>();
  const onScoreRef = useRef(onScoreUpdate);
  const onOddsRef = useRef(onOddsUpdate);
  onScoreRef.current = onScoreUpdate;
  onOddsRef.current = onOddsUpdate;

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      try {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live-updates`);
        wsRef.current = ws;

        ws.onopen = () => setConnected(true);

        ws.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data);
            if (message.type === 'scoreUpdate' && message.data) {
              onScoreRef.current?.(message.data as ScoreUpdate);
            } else if (message.type === 'oddsUpdate' && message.data) {
              onOddsRef.current?.(message.data as OddsUpdate);
            }
          } catch {
            /* ignore malformed frames */
          }
        };

        const onDrop = () => {
          setConnected(false);
          wsRef.current = null;
          if (!disposed) reconnectTimer.current = setTimeout(connect, 5000);
        };
        ws.onclose = onDrop;
        ws.onerror = () => ws.close();
      } catch {
        reconnectTimer.current = setTimeout(connect, 5000);
      }
    };

    connect();
    return () => {
      disposed = true;
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [enabled]);

  return { connected };
}
