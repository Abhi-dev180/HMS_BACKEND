const { WebSocketServer } = require('ws');

let wss;

const initWebSocket = (server) => {
  wss = new WebSocketServer({ server });

  wss.on('connection', (ws) => {
    ws.channels = new Set();
    console.log('[WebSocket] Client connected');

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw || '{}'));
        const { type, data = {} } = msg;
        if (type === 'SUBSCRIBE_CHANNEL' && data.channel) {
          ws.channels.add(String(data.channel));
          if (ws.readyState === 1) {
            ws.send(JSON.stringify({ type: 'CHANNEL_SUBSCRIBED', data: { channel: String(data.channel) } }));
          }
        } else if (type === 'UNSUBSCRIBE_CHANNEL' && data.channel) {
          ws.channels.delete(String(data.channel));
        } else if (type === 'PING') {
          if (ws.readyState === 1) {
            ws.send(JSON.stringify({ type: 'PONG', data: { ts: Date.now() } }));
          }
        }
      } catch (_) {
        // Ignore malformed non-JSON messages
      }
    });

    ws.on('close', () => {
      console.log('[WebSocket] Client disconnected');
    });
  });

  console.log('[WebSocket] Server initialized');
};

const broadcast = (type, data = {}, channel = null) => {
  if (!wss) {
    console.warn('[WebSocket] Server not initialized yet');
    return;
  }
  const payload = JSON.stringify({ type, data, ...(channel ? { channel } : {}) });
  wss.clients.forEach((client) => {
    if (client.readyState !== 1) return;
    if (channel && client.channels && !client.channels.has(channel) && !client.channels.has('opd:global')) {
      return;
    }
    client.send(payload);
  });
};

module.exports = {
  initWebSocket,
  broadcast
};
