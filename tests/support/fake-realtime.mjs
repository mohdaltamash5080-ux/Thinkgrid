/**
 * The part of Supabase Realtime that this app uses: join a public channel, keep
 * the socket alive, and receive broadcasts sent over HTTP. Text frames only.
 */
import { createHash } from "node:crypto";

const sockets = new Map(); // socket -> Map(topic -> join ref)
let on = true;

export function setRealtime(value) {
  on = value;
  if (!on) for (const socket of sockets.keys()) socket.destroy();
}

function frame(text) {
  const body = Buffer.from(text);
  const head = body.length < 126 ? Buffer.from([0x81, body.length]) : Buffer.from([0x81, 126, body.length >> 8, body.length & 255]);
  return Buffer.concat([head, body]);
}

/** Phoenix has two formats. Replies go back in the one that was used. */
const pack = (list, joinRef, ref, topic, event, payload) =>
  JSON.stringify(list ? [joinRef, ref, topic, event, payload] : { join_ref: joinRef, ref, topic, event, payload });

export function openSocket(request, socket) {
  if (!on || !request.url.startsWith("/realtime/v1/websocket") || !request.url.includes("apikey=")) return socket.destroy();
  const accept = createHash("sha1").update(`${request.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  const topics = new Map();
  sockets.set(socket, topics);
  const end = () => sockets.delete(socket);
  socket.on("close", end).on("error", end);

  let pending = Buffer.alloc(0);
  socket.on("data", (chunk) => {
    pending = Buffer.concat([pending, chunk]);
    while (pending.length >= 6) {
      let size = pending[1] & 127;
      let at = 2;
      if (size === 126) {
        size = pending.readUInt16BE(2);
        at = 4;
      }
      if (pending.length < at + 4 + size) return;
      const mask = pending.subarray(at, at + 4);
      const body = Buffer.from(pending.subarray(at + 4, at + 4 + size).map((byte, i) => byte ^ mask[i % 4]));
      const kind = pending[0] & 15;
      pending = pending.subarray(at + 4 + size);
      if (kind === 8) return socket.end();
      if (kind !== 1) continue;
      const message = JSON.parse(body.toString());
      const list = Array.isArray(message);
      const [joinRef, ref, topic, event] = list ? message : [message.join_ref, message.ref, message.topic, message.event];
      if (event === "phx_join") topics.set(topic, { list, joinRef });
      if (event === "phx_leave") topics.delete(topic);
      socket.write(frame(pack(list, joinRef, ref, topic, "phx_reply", { status: "ok", response: { postgres_changes: [] } })));
    }
  });
}

export function broadcast(messages) {
  for (const { topic, event, payload } of messages) {
    for (const [socket, topics] of sockets) {
      const joined = topics.get(`realtime:${topic}`);
      if (joined) socket.write(frame(pack(joined.list, joined.joinRef, null, `realtime:${topic}`, "broadcast", { type: "broadcast", event, payload })));
    }
  }
}
