/**
 * ============================================================================
 * EQUIDELI — NATIVE WEBSOCKET STOMP CLIENT (PHASE 5 REAL-TIME TRACKING)
 * ============================================================================
 * Zero-dependency STOMP 1.1 / 1.2 client over native HTML5 WebSocket:
 * 1. Gửi JWT Authentication qua STOMP CONNECT header (an toàn, không lộ qua URL/query).
 * 2. Tự động kết nối lại (Auto-reconnect) với exponential backoff khi mất kết nối.
 * 3. Hỗ trợ đa kênh (Topics) với id đăng ký duy nhất.
 * 4. Tự động đồng bộ hóa REST sau khi kết nối lại (reconnect catch-up).
 * 5. Quản lý trạng thái: CONNECTING, CONNECTED, RECONNECTING, DISCONNECTED.
 * ============================================================================
 */

export type StompConnectionStatus =
  | "CONNECTING"
  | "CONNECTED"
  | "RECONNECTING"
  | "DISCONNECTED";

export interface StompFrame {
  command: string;
  headers: Record<string, string>;
  body: string;
}

export type MessageHandler<T = any> = (payload: T, frame: StompFrame) => void;
export type StatusHandler = (status: StompConnectionStatus) => void;
export type ErrorHandler = (error: string, frame?: StompFrame) => void;

export interface StompSubscription {
  id: string;
  destination: string;
  unsubscribe: () => void;
}

export interface StompClientOptions {
  url?: string;
  getToken?: () => string | null;
  heartbeatMs?: number; // Mặc định 10,000ms
  reconnectDelayMs?: number; // Mặc định ban đầu 1,500ms
  maxReconnectDelayMs?: number; // Tối đa 15,000ms
  onStatusChange?: StatusHandler;
  onError?: ErrorHandler;
  onReconnect?: () => void;
}

/**
 * Xác định WebSocket URL từ biến môi trường hoặc window.location
 */
export function getTrackingWebSocketUrl(): string {
  if (typeof window === "undefined") return "ws://localhost:8080/ws/tracking";

  const envWsUrl = import.meta.env.VITE_WS_URL || import.meta.env.VITE_WS_BASE_URL;
  if (envWsUrl && typeof envWsUrl === "string") {
    let ws = envWsUrl.trim();
    if (ws.startsWith("http://")) {
      ws = "ws://" + ws.substring(7);
    } else if (ws.startsWith("https://")) {
      ws = "wss://" + ws.substring(8);
    }
    return ws.endsWith("/ws/tracking") ? ws : ws.replace(/\/+$/, "") + "/ws/tracking";
  }

  const apiBase = import.meta.env.VITE_API_BASE_URL || "http://localhost:8080/api";
  try {
    const url = new URL(apiBase, window.location.origin);
    const wsProtocol = url.protocol === "https:" ? "wss:" : "ws:";
    return `${wsProtocol}//${url.host}/ws/tracking`;
  } catch {
    const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${wsProtocol}//${window.location.host}/ws/tracking`;
  }
}

function getStoredJwtToken(): string | null {
  if (typeof window === "undefined") return null;
  return sessionStorage.getItem("token") || localStorage.getItem("token");
}

export class StompClient {
  private wsUrl: string;
  private getToken: () => string | null;
  private heartbeatMs: number;
  private reconnectDelayMs: number;
  private maxReconnectDelayMs: number;
  private currentReconnectDelay: number;

  private ws: WebSocket | null = null;
  private status: StompConnectionStatus = "DISCONNECTED";
  private subCounter = 0;
  private subscriptions: Map<
    string,
    { id: string; destination: string; handler: MessageHandler }
  > = new Map();

  private statusListeners: Set<StatusHandler> = new Set();
  private errorListeners: Set<ErrorHandler> = new Set();
  private reconnectListeners: Set<() => void> = new Set();

  private reconnectTimer: any = null;
  private heartbeatTimer: any = null;
  private lastServerActivity = Date.now();
  private isExplicitlyClosed = false;
  private hasConnectedOnce = false;

  constructor(options: StompClientOptions = {}) {
    this.wsUrl = options.url || getTrackingWebSocketUrl();
    this.getToken = options.getToken || getStoredJwtToken;
    this.heartbeatMs = options.heartbeatMs ?? 10000;
    this.reconnectDelayMs = options.reconnectDelayMs ?? 1500;
    this.maxReconnectDelayMs = options.maxReconnectDelayMs ?? 15000;
    this.currentReconnectDelay = this.reconnectDelayMs;

    if (options.onStatusChange) this.statusListeners.add(options.onStatusChange);
    if (options.onError) this.errorListeners.add(options.onError);
    if (options.onReconnect) this.reconnectListeners.add(options.onReconnect);
  }

  public getStatus(): StompConnectionStatus {
    return this.status;
  }

  public isConnected(): boolean {
    return this.status === "CONNECTED";
  }

  public onStatusChange(handler: StatusHandler): () => void {
    this.statusListeners.add(handler);
    return () => this.statusListeners.delete(handler);
  }

  public onError(handler: ErrorHandler): () => void {
    this.errorListeners.add(handler);
    return () => this.errorListeners.delete(handler);
  }

  public onReconnect(handler: () => void): () => void {
    this.reconnectListeners.add(handler);
    return () => this.reconnectListeners.delete(handler);
  }

  private setStatus(newStatus: StompConnectionStatus) {
    if (this.status !== newStatus) {
      this.status = newStatus;
      this.statusListeners.forEach((fn) => {
        try {
          fn(newStatus);
        } catch (e) {
          console.error("[STOMP] Status listener error:", e);
        }
      });
    }
  }

  /**
   * Khởi tạo kết nối STOMP qua WebSocket
   */
  public connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.isExplicitlyClosed = false;
    this.setStatus(this.hasConnectedOnce ? "RECONNECTING" : "CONNECTING");

    try {
      this.ws = new WebSocket(this.wsUrl);
    } catch (err: any) {
      this.handleSocketError(err?.message || "Không thể tạo kết nối WebSocket");
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.sendConnectFrame();
    };

    this.ws.onmessage = (event: MessageEvent) => {
      this.lastServerActivity = Date.now();
      if (typeof event.data === "string") {
        this.parseIncomingData(event.data);
      }
    };

    this.ws.onerror = (event: Event) => {
      // Browser WebSocket onerror provides minimal info for security
      this.handleSocketError("Lỗi kết nối WebSocket real-time");
    };

    this.ws.onclose = () => {
      this.cleanupHeartbeat();
      if (!this.isExplicitlyClosed) {
        this.setStatus("RECONNECTING");
        this.scheduleReconnect();
      } else {
        this.setStatus("DISCONNECTED");
      }
    };
  }

  /**
   * Gửi khung CONNECT với Authorization header
   */
  private sendConnectFrame(): void {
    const token = this.getToken();
    const headers: Record<string, string> = {
      "accept-version": "1.2,1.1,1.0",
      "heart-beat": `${this.heartbeatMs},${this.heartbeatMs}`,
    };

    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    this.sendFrame("CONNECT", headers, "");
  }

  /**
   * Đăng ký nhận thông điệp từ một Topic
   */
  public subscribe<T = any>(
    destination: string,
    handler: MessageHandler<T>
  ): StompSubscription {
    this.subCounter += 1;
    const subId = `sub-${this.subCounter}-${Date.now()}`;

    const subRecord = {
      id: subId,
      destination,
      handler: handler as MessageHandler,
    };
    this.subscriptions.set(subId, subRecord);

    if (this.status === "CONNECTED") {
      this.sendFrame("SUBSCRIBE", {
        id: subId,
        destination,
        ack: "auto",
      });
    }

    return {
      id: subId,
      destination,
      unsubscribe: () => {
        this.unsubscribe(subId);
      },
    };
  }

  public unsubscribe(subId: string): void {
    const sub = this.subscriptions.get(subId);
    if (sub) {
      this.subscriptions.delete(subId);
      if (this.status === "CONNECTED") {
        this.sendFrame("UNSUBSCRIBE", { id: subId });
      }
    }
  }

  /**
   * Đóng kết nối có chủ đích
   */
  public disconnect(): void {
    this.isExplicitlyClosed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.cleanupHeartbeat();

    if (this.ws && this.status === "CONNECTED") {
      try {
        this.sendFrame("DISCONNECT", {});
      } catch {
        // bỏ qua lỗi khi ngắt kết nối
      }
    }

    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // bỏ qua
      }
      this.ws = null;
    }

    this.subscriptions.clear();
    this.setStatus("DISCONNECTED");
  }

  /**
   * Gửi STOMP Frame thô qua WebSocket
   */
  private sendFrame(
    command: string,
    headers: Record<string, string>,
    body: string = ""
  ): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    let frame = `${command}\n`;
    for (const [k, v] of Object.entries(headers)) {
      frame += `${k}:${v}\n`;
    }
    frame += `\n${body}\0`;

    this.ws.send(frame);
  }

  /**
   * Phân tích luồng dữ liệu STOMP nhận được
   */
  private parseIncomingData(data: string): void {
    // Luồng dữ liệu có thể chứa nhiều frame cách nhau bởi ký tự NULL (\0)
    const rawFrames = data.split("\0");

    for (const raw of rawFrames) {
      const trimmed = raw.trim();
      if (!trimmed) {
        // Nhận Ping/Heartbeat từ Server (\n)
        continue;
      }

      const frame = this.parseSingleFrame(raw);
      if (!frame) continue;

      this.handleFrame(frame);
    }
  }

  private parseSingleFrame(raw: string): StompFrame | null {
    const doubleNewlineIndex = raw.indexOf("\n\n");
    const carriageDoubleNewlineIndex = raw.indexOf("\r\n\r\n");

    let headerPart = "";
    let bodyPart = "";

    if (doubleNewlineIndex !== -1 && (carriageDoubleNewlineIndex === -1 || doubleNewlineIndex < carriageDoubleNewlineIndex)) {
      headerPart = raw.substring(0, doubleNewlineIndex);
      bodyPart = raw.substring(doubleNewlineIndex + 2);
    } else if (carriageDoubleNewlineIndex !== -1) {
      headerPart = raw.substring(0, carriageDoubleNewlineIndex);
      bodyPart = raw.substring(carriageDoubleNewlineIndex + 4);
    } else {
      headerPart = raw;
      bodyPart = "";
    }

    const lines = headerPart.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
    if (lines.length === 0) return null;

    const command = lines[0].toUpperCase();
    const headers: Record<string, string> = {};

    for (let i = 1; i < lines.length; i++) {
      const colonIndex = lines[i].indexOf(":");
      if (colonIndex !== -1) {
        const key = lines[i].substring(0, colonIndex).trim();
        const value = lines[i].substring(colonIndex + 1).trim();
        if (!headers[key]) {
          headers[key] = value;
        }
      }
    }

    return { command, headers, body: bodyPart };
  }

  /**
   * Xử lý từng frame STOMP theo giao thức
   */
  private handleFrame(frame: StompFrame): void {
    switch (frame.command) {
      case "CONNECTED": {
        const isReconnect = this.hasConnectedOnce;
        this.hasConnectedOnce = true;
        this.currentReconnectDelay = this.reconnectDelayMs;
        this.setStatus("CONNECTED");
        this.startHeartbeat();

        // Gửi lại toàn bộ SUBSCRIBE đang có
        this.subscriptions.forEach((sub) => {
          this.sendFrame("SUBSCRIBE", {
            id: sub.id,
            destination: sub.destination,
            ack: "auto",
          });
        });

        // Báo hiệu tái kết nối để frontend trigger REST catch-up sync
        if (isReconnect) {
          this.reconnectListeners.forEach((fn) => {
            try {
              fn();
            } catch (e) {
              console.error("[STOMP] Reconnect listener error:", e);
            }
          });
        }
        break;
      }

      case "MESSAGE": {
        const subId = frame.headers["subscription"] || frame.headers["sub-id"];
        const dest = frame.headers["destination"];

        let payload: any = frame.body;
        try {
          payload = JSON.parse(frame.body);
        } catch {
          // giữ nguyên text nếu không phải JSON
        }

        if (subId && this.subscriptions.has(subId)) {
          this.subscriptions.get(subId)!.handler(payload, frame);
        } else if (dest) {
          // Fallback so khớp theo destination
          this.subscriptions.forEach((sub) => {
            if (sub.destination === dest) {
              sub.handler(payload, frame);
            }
          });
        }
        break;
      }

      case "ERROR": {
        const message = frame.headers["message"] || "STOMP protocol error";
        console.warn("[STOMP] Error frame received:", message, frame.body);
        this.errorListeners.forEach((fn) => {
          try {
            fn(message, frame);
          } catch (e) {
            console.error("[STOMP] Error listener fail:", e);
          }
        });
        break;
      }

      case "RECEIPT":
        break;

      default:
        break;
    }
  }

  private handleSocketError(msg: string): void {
    this.errorListeners.forEach((fn) => {
      try {
        fn(msg);
      } catch (e) {
        console.error("[STOMP] Error listener fail:", e);
      }
    });
  }

  private scheduleReconnect(): void {
    if (this.isExplicitlyClosed) return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);

    const delay = this.currentReconnectDelay;
    this.currentReconnectDelay = Math.min(
      this.currentReconnectDelay * 1.5,
      this.maxReconnectDelayMs
    );

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.isExplicitlyClosed && this.status !== "CONNECTED") {
        this.connect();
      }
    }, delay);
  }

  private startHeartbeat(): void {
    this.cleanupHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        // STOMP 1.2: Heartbeat là ký tự newline '\n'
        this.ws.send("\n");
      }
    }, this.heartbeatMs);
  }

  private cleanupHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }
}

/**
 * Singleton instance dùng chung toàn ứng dụng (nếu cần)
 */
let sharedStompClient: StompClient | null = null;

export function getSharedStompClient(): StompClient {
  if (!sharedStompClient) {
    sharedStompClient = new StompClient();
  }
  return sharedStompClient;
}
