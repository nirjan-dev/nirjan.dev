---
title: A WebSocket client that reconnects on its own
excerpt: 'Restarting a WebSocket server during development shouldn’t mean refreshing every open tab. The tricky bit is knowing when to stop retrying.'
publishDate: '2025-01-10T06:57:16Z'
tags: [websockets, typescript, javascript]
---

Every time I restart the server, the browser closes its WebSocket. Starting the server again doesn’t bring that connection back. I wanted a small wrapper so I could keep working without reloading the page and losing whatever state I was testing.

## Which event should trigger a retry?

`new WebSocket(url)` starts a connection. Getting a socket back doesn’t mean it’s ready to send messages yet.

- `open` is when I can start sending. It’s also when I reset the retry count.
- `message` is where I pass incoming data to the application.
- `error` is useful for reporting a problem. A failed connection also fires `close`, so scheduling a retry in both handlers can give me two timers.
- `close` is the one place I decide whether to try again.

There’s a catch with that last one. If I call `disconnect()` myself, I’ll get a `close` event too. By the time it arrives, `readyState` is already `CLOSED`. Checking for `CLOSING` in the handler is too late.

## Only the current socket can schedule a retry

I keep a reference to the active socket. On a deliberate disconnect, I clear that reference **before** asking the browser to close it. A late event from that socket can’t restart the connection or interfere with a new one.

The other bit of state is a single timer. If the server stays down, I wait 1, 2, 4, 8, 16, 32 and then 60 seconds between attempts. I cap the delay at a minute and stop after 20 retries by default.

```ts
type WebsocketClientConfig = {
  url: string;
  maxReconnectAttempts?: number;
  reconnectInterval?: number;
  onConnect?: () => void;
  onDisconnect?: (event: CloseEvent) => void;
  onError?: (event: Event) => void;
  onMessage?: (data: string) => void;
  onRetryLimit?: () => void;
};

export class WebsocketClient {
  private ws?: WebSocket;
  private timer?: ReturnType<typeof setTimeout>;
  private attempts = 0;
  private config: WebsocketClientConfig;

  constructor(config: WebsocketClientConfig) {
    this.config = config;
  }

  connect() {
    if (this.ws) return;
    this.cancelReconnect();
    const socket = new WebSocket(this.config.url);
    this.ws = socket;

    socket.onopen = () => {
      if (this.ws !== socket) return;
      this.attempts = 0;
      this.config.onConnect?.();
    };
    socket.onmessage = ({ data }) => {
      if (this.ws === socket && typeof data === 'string') {
        this.config.onMessage?.(data);
      }
    };
    socket.onerror = (event) => {
      if (this.ws === socket) this.config.onError?.(event);
    };
    socket.onclose = (event) => {
      if (this.ws !== socket) return;
      this.ws = undefined;
      this.scheduleReconnect();
      this.config.onDisconnect?.(event);
    };
  }

  private scheduleReconnect() {
    const { maxReconnectAttempts = 20, reconnectInterval = 1000 } = this.config;
    if (this.attempts >= maxReconnectAttempts) {
      this.config.onRetryLimit?.();
      return;
    }
    const delay = Math.min(reconnectInterval * 2 ** this.attempts, 60_000);
    this.timer = setTimeout(() => {
      this.attempts++;
      this.connect();
    }, delay);
  }

  private cancelReconnect() {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  disconnect() {
    this.cancelReconnect();
    this.attempts = 0;
    const socket = this.ws;
    this.ws = undefined;
    socket?.close(1000, 'Normal closure');
  }

  send(data: string) {
    if (this.ws?.readyState !== WebSocket.OPEN) {
      throw new Error('WebSocket is not connected');
    }
    this.ws.send(data);
  }
}
```

I’m letting constructor errors like an invalid URL reach the caller. Waiting a minute won’t fix a typo. Connection failures that happen asynchronously go through the event handlers instead.

## Trying it out

With a local server accepting text messages on port 8080, I can connect explicitly and send a message each time the socket opens:

```ts
const client = new WebsocketClient({
  url: 'ws://localhost:8080',
  onConnect: () => client.send('hello'),
  onMessage: (message) => console.log(message),
  onDisconnect: (event) => console.log('Closed:', event.code),
  onRetryLimit: () => console.log('Server still offline'),
});

client.connect();
```

The first thing I’d test is restarting the server. The more interesting test is stopping it, calling `client.disconnect()` while the timer is pending, then bringing the server back. The tab should stay quiet until I call `connect()` again.

This version retries any close from the server. For a real application I’d check which close codes mean “don’t retry” and add some randomness to the delay so all clients don’t reconnect at once. I’d also decide what to do about missed messages. Reopening a socket doesn’t replay them.
