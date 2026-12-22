import { useEffect, useRef, useState } from "react";
import { WS_BASE_URL } from "../api/client.js";

const INITIAL_RETRY_MS = 1000;
const MAX_RETRY_MS = 15000;

export function useCallSocket({
  onIncomingCall,
  onCallStatusUpdated,
  enabled = true,
} = {}) {
  const [status, setStatus] = useState(enabled ? "connecting" : "closed");
  const [lastEventAt, setLastEventAt] = useState(null);

  const incomingRef = useRef(onIncomingCall);
  incomingRef.current = onIncomingCall;

  const statusRef = useRef(onCallStatusUpdated);
  statusRef.current = onCallStatusUpdated;

  useEffect(() => {
    if (!enabled) {
      setStatus("closed");
      return undefined;
    }

    let socket = null;
    let reconnectTimer = null;
    let retryDelay = INITIAL_RETRY_MS;
    let disposed = false;
    let hasConnectedOnce = false;

    const connect = () => {
      if (disposed) return;

      setStatus(hasConnectedOnce ? "reconnecting" : "connecting");
      const url = `${WS_BASE_URL}/ws/calls/`;

      try {
        socket = new WebSocket(url);
      } catch {
        scheduleReconnect();
        return;
      }

      socket.onopen = () => {
        if (disposed) {
          socket.close();
          return;
        }
        hasConnectedOnce = true;
        retryDelay = INITIAL_RETRY_MS;
        setStatus("open");
      };

      socket.onmessage = (event) => {
        if (disposed) return;
        let data;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }

        if (data?.type === "incoming_call" && data?.payload) {
          setLastEventAt(new Date().toISOString());
          incomingRef.current?.(data.payload);
        } else if (data?.type === "call_status_updated" && data?.payload) {
          setLastEventAt(new Date().toISOString());
          statusRef.current?.(data.payload);
        }
      };

      socket.onerror = () => {
        // Let onclose handle reconnection deterministically.
      };

      socket.onclose = () => {
        if (disposed) return;
        scheduleReconnect();
      };
    };

    const scheduleReconnect = () => {
      if (disposed) return;
      setStatus("reconnecting");
      reconnectTimer = window.setTimeout(() => {
        retryDelay = Math.min(retryDelay * 2, MAX_RETRY_MS);
        connect();
      }, retryDelay);
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
        socket.close();
      }
    };
  }, [enabled]);

  return { status, lastEventAt };
}
