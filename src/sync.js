// 跨设备实时同步模块：MQTT over WSS（主通道，支持公网/GitHub Pages）+ localStorage（同机兜底）
const BROKERS = [
  { host: "broker.emqx.io", port: 8084, path: "/mqtt", name: "EMQX" },
  { host: "broker.hivemq.com", port: 8884, path: "/mqtt", name: "HiveMQ" },
];

const ROOM_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const STORAGE_KEY = "abcd-projection-data-v2";

export function generateRoomCode(length = 6) {
  let code = "";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  for (let i = 0; i < length; i++) {
    code += ROOM_CHARS[bytes[i] % ROOM_CHARS.length];
  }
  return code;
}

export function normalizeRoomCode(raw) {
  return String(raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
}

export function getRoomFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return normalizeRoomCode(params.get("room"));
}

export function saveLocalState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // 忽略隐私模式或配额错误
  }
}

export function loadLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function getPaho() {
  if (window.Paho?.Client && window.Paho?.Message) {
    return { Client: window.Paho.Client, Message: window.Paho.Message };
  }
  if (window.Paho?.MQTT?.Client && window.Paho?.MQTT?.Message) {
    return { Client: window.Paho.MQTT.Client, Message: window.Paho.MQTT.Message };
  }
  return null;
}

export class RoomSync {
  /**
   * @param {Object} options
   * @param {"phone"|"screen"} options.role
   * @param {string} options.room
   * @param {(status: string, detail?: string) => void} [options.onStatus]
   * @param {(state: any) => void} [options.onState]
   * @param {(msg: any) => void} [options.onHello]
   */
  constructor({ role, room, onStatus, onState, onHello }) {
    this.role = role;
    this.room = normalizeRoomCode(room);
    this.onStatus = onStatus || (() => {});
    this.onState = onState || (() => {});
    this.onHello = onHello || (() => {});

    this.client = null;
    this.connected = false;
    this.destroyed = false;
    this.brokerIndex = 0;
    this.reconnectTimer = null;
    this.pendingState = null;
  }

  get stateTopic() {
    return `abcd-cards/v2/${this.room}/state`;
  }

  get helloTopic() {
    return `abcd-cards/v2/${this.room}/hello`;
  }

  connect() {
    if (this.destroyed || !this.room) return;
    const paho = getPaho();
    if (!paho) {
      this.onStatus("offline", "同步库未加载，仅本机可用");
      return;
    }

    this.cleanupClient();
    const broker = BROKERS[this.brokerIndex % BROKERS.length];
    const clientId = `abcd-${this.role}-${this.room}-${Math.random().toString(36).slice(2, 8)}`;

    this.onStatus("connecting", `正在连接 ${broker.name}...`);

    try {
      const client = new paho.Client(broker.host, broker.port, broker.path, clientId);
      this.client = client;

      client.onConnectionLost = () => {
        this.connected = false;
        if (this.destroyed) return;
        this.onStatus("reconnecting", "连接断开，自动重连中...");
        this.scheduleReconnect();
      };

      client.onMessageArrived = (message) => {
        try {
          const payload = JSON.parse(message.payloadString);
          if (message.destinationName === this.stateTopic) {
            this.onState(payload);
          } else if (message.destinationName === this.helloTopic) {
            this.onHello(payload);
          }
        } catch {
          // 忽略异常消息
        }
      };

      client.connect({
        useSSL: true,
        timeout: 8,
        keepAliveInterval: 25,
        cleanSession: true,
        onSuccess: () => {
          if (this.destroyed) return;
          this.connected = true;
          this.onStatus("connected", `已连接 (${broker.name})`);

          if (this.role === "screen") {
            client.subscribe(this.stateTopic, { qos: 0 });
            client.subscribe(this.helloTopic, { qos: 0 });
            this.sendHello({ from: "screen", at: Date.now() });
          } else {
            client.subscribe(this.helloTopic, { qos: 0 });
            this.sendHello({ from: "phone", at: Date.now() });
            if (this.pendingState) {
              this.publishState(this.pendingState);
            }
          }
        },
        onFailure: () => {
          this.connected = false;
          if (this.destroyed) return;
          this.brokerIndex = (this.brokerIndex + 1) % BROKERS.length;
          this.onStatus("reconnecting", "切换备用线路重连中...");
          this.scheduleReconnect();
        },
      });
    } catch {
      this.brokerIndex = (this.brokerIndex + 1) % BROKERS.length;
      this.scheduleReconnect();
    }
  }

  scheduleReconnect() {
    clearTimeout(this.reconnectTimer);
    if (this.destroyed) return;
    this.reconnectTimer = setTimeout(() => this.connect(), 2500);
  }

  publishState(state) {
    this.pendingState = state;
    saveLocalState(state);
    const paho = getPaho();
    if (!this.connected || !this.client || !paho) return false;
    try {
      const msg = new paho.Message(JSON.stringify(state));
      msg.destinationName = this.stateTopic;
      msg.qos = 0;
      msg.retained = true;
      this.client.send(msg);
      return true;
    } catch {
      return false;
    }
  }

  sendHello(payload) {
    const paho = getPaho();
    if (!this.connected || !this.client || !paho) return;
    try {
      const msg = new paho.Message(JSON.stringify(payload));
      msg.destinationName = this.helloTopic;
      msg.qos = 0;
      msg.retained = false;
      this.client.send(msg);
    } catch {
      // ignore
    }
  }

  cleanupClient() {
    clearTimeout(this.reconnectTimer);
    if (this.client) {
      try {
        if (this.connected) this.client.disconnect();
      } catch {
        // ignore
      }
      this.client = null;
      this.connected = false;
    }
  }

  destroy() {
    this.destroyed = true;
    this.cleanupClient();
  }
}
