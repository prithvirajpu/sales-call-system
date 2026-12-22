import { useEffect, useRef, useState } from "react";
import { WS_BASE_URL } from "../api/client.js";

const INITIAL_RETRY_MS = 1000;
const MAX_RETRY_MS = 15000;
const HEARTBEAT_INTERVAL_MS = 25000;

export function useCallSocket({
  onIncomingCall,
  onCallStatusUpdated,
  enabled = true,
} = {}) {
  const [status, setStatus] = useState(enabled ? "connecting" : "closed");
  const [lastEventAt, setLastEventAt] = useState(null);

  const incomingRef = useRef(onIncomingCall);
  const statusRef = useRef(onCallStatusUpdated);

  // Sync latest handlers via effects so the WebSocket listener never holds stale closures.
  useEffect(() => {
    incomingRef.current = onIncomingCall;
  }, [onIncomingCall]);

  useEffect(() => {
    statusRef.current = onCallStatusUpdated;
  }, [onCallStatusUpdated]);

  useEffect(() => {
    if (!enabled) {
      setStatus("closed");
      return undefined;
    }

    let socket = null;
    let reconnectTimer = null;
    let heartbeatTimer = null;
    let retryDelay = INITIAL_RETRY_MS;
    let disposed = false;
    let hasConnectedOnce = false;

    const clearHeartbeat = () => {
      if (heartbeatTimer !== null) {
        window.clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    };

    const connect = () => {
      if (disposed) return;

      clearHeartbeat();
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

        heartbeatTimer = window.setInterval(() => {
          if (socket && socket.readyState === WebSocket.OPEN) {
            try {
              socket.send(JSON.stringify({ type: "ping" }));
            } catch {
              // Connection teardown handled by onclose.
            }
          }
        }, HEARTBEAT_INTERVAL_MS);
      };

      socket.onmessage = (event) => {
        if (disposed) return;
        let data;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }

        if (data?.type === "connection_ack" || data?.type === "pong") {
          return;
        }

        if (data?.type === "incoming_call" && data?.payload) {
          setLastEventAt(new Date().toISOString());
          try {
            incomingRef.current?.(data.payload);
          } catch (err) {
            console.error("useCallSocket onIncomingCall error:", err);
          }
        } else if (data?.type === "call_status_updated" && data?.payload) {
          setLastEventAt(new Date().toISOString());
          try {
            statusRef.current?.(data.payload);
          } catch (err) {
            console.error("useCallSocket onCallStatusUpdated error:", err);
          }
        }
      };

      socket.onerror = () => {
        // Let onclose handle reconnection deterministically.
      };

      socket.onclose = () => {
        clearHeartbeat();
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
      clearHeartbeat();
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
