"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { post, RoundRequestError } from "@/components/play/round-client";
import { isRunning, type RoomReply, type RoomState } from "@/lib/live";
import { supabaseConfig } from "@/lib/supabase/config";

/** How often to ask. Each request also tells the server that this player is still here. */
const EVERY_MS = { connected: 5000, match: 1500, waiting: 3000 };

export type RoomAction = { action: "join" | "sync" | "leave" | "start" } | { action: "change"; gameId: string; level: number } | { action: "invite"; username: string };

/**
 * Keeps a room up to date. Supabase Realtime says when to look, and regular
 * requests carry on underneath, so a blocked or dropped socket only makes
 * updates a second or so slower.
 */
export function useRoom(code: string, first: RoomReply) {
  const [room, setRoom] = useState<RoomState | null>(first.room);
  const [connected, setConnected] = useState(false);
  const [offline, setOffline] = useState(false);
  const clock = useRef({ offset: 0, trip: Infinity });
  const latest = useRef(0);

  /** Takes in any reply that carries the room, unless a newer one is already showing. */
  const accept = useCallback((reply: RoomReply, sentAt: number) => {
    const at = Date.now();
    const trip = at - sentAt;
    // The quickest reply gives the best guess at the server's clock.
    if (trip <= clock.current.trip) clock.current = { offset: reply.now - (sentAt + trip / 2), trip };
    if (reply.now < latest.current) return;
    latest.current = reply.now;
    setRoom(reply.room);
    setOffline(false);
  }, []);

  const act = useCallback(
    async (body: RoomAction) => {
      const sentAt = Date.now();
      const reply = await post<RoomReply>(`/api/live/${code}`, body);
      accept(reply, sentAt);
      return reply.room;
    },
    [code, accept],
  );

  const sync = useCallback(async () => {
    try {
      await act({ action: "sync" });
    } catch (error) {
      if (error instanceof RoundRequestError && error.code === "unavailable") setOffline(true);
    }
  }, [act]);

  const inside = room !== null;
  const every = connected ? EVERY_MS.connected : isRunning(room?.match ?? null) ? EVERY_MS.match : EVERY_MS.waiting;
  useEffect(() => {
    if (!inside) return;
    const timer = setInterval(() => void sync(), every);
    const look = () => document.visibilityState === "visible" && void sync();
    document.addEventListener("visibilitychange", look);
    window.addEventListener("online", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("online", look);
    };
  }, [inside, every, sync]);

  const channel = room?.channel;
  useEffect(() => {
    const config = supabaseConfig();
    if (!channel || !config) return;
    let closed = false;
    let stop = () => {};
    // Loaded only here, so no other page carries it.
    void import("@supabase/realtime-js")
      .then(({ RealtimeClient }) => {
        if (closed) return;
        const client = new RealtimeClient(`${config.url.replace(/^http/, "ws")}/realtime/v1`, { params: { apikey: config.key } });
        client
          .channel(`room:${channel}`)
          .on("broadcast", { event: "changed" }, () => void sync())
          .subscribe((status) => !closed && setConnected(status === "SUBSCRIBED"));
        stop = () => void client.removeAllChannels().then(() => client.disconnect());
      })
      .catch(() => {});
    return () => {
      closed = true;
      stop();
    };
  }, [channel, sync]);

  /** Now, by the server's clock. */
  const serverNow = useCallback(() => Date.now() + clock.current.offset, []);
  return { room, act, accept, serverNow, offline };
}
