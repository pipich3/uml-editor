import { Redis } from "ioredis";
import type { Channel, ChannelPayloads } from "./index";

export type Handler<C extends Channel> = (payload: ChannelPayloads[C]) => void | Promise<void>;

export interface EventBus {
  publish<C extends Channel>(channel: C, payload: ChannelPayloads[C]): Promise<void>;
  subscribe<C extends Channel>(channel: C, handler: Handler<C>): Promise<void>;
  close(): Promise<void>;
}

type RedisFactory = (url: string) => Redis;

export function createRedisBus(url: string, factory: RedisFactory = (u) => new Redis(u)): EventBus {
  const publisher = factory(url);
  let subscriber: Redis | null = null;
  const handlers = new Map<string, Handler<Channel>[]>();

  const ensureSubscriber = () => {
    if (subscriber) return subscriber;
    subscriber = factory(url);
    subscriber.on("message", (channel: string, raw: string) => {
      let payload: unknown;
      try {
        payload = JSON.parse(raw);
      } catch {
        console.error(`[bus] ignoring non-JSON message on ${channel}`);
        return;
      }
      for (const handler of handlers.get(channel) ?? []) {
        Promise.resolve()
          .then(() => handler(payload as never))
          .catch((err) => console.error(`[bus] handler for ${channel} failed:`, err));
      }
    });
    return subscriber;
  };

  return {
    async publish(channel, payload) {
      await publisher.publish(channel, JSON.stringify(payload));
    },
    async subscribe(channel, handler) {
      const sub = ensureSubscriber();
      const list = handlers.get(channel) ?? [];
      if (list.length === 0) await sub.subscribe(channel);
      list.push(handler as Handler<Channel>);
      handlers.set(channel, list);
    },
    async close() {
      publisher.disconnect();
      subscriber?.disconnect();
    },
  };
}

export function createNoopBus(service: string): EventBus {
  let warned = false;
  return {
    async publish(channel) {
      if (!warned) console.warn(`[${service}] REDIS_URL is not set: event "${channel}" and later events are dropped`);
      warned = true;
    },
    async subscribe() {},
    async close() {},
  };
}

export function createBusFromEnv(service: string): EventBus {
  const url = process.env.REDIS_URL;
  if (!url) {
    console.warn(`[${service}] REDIS_URL is not set: running without the event bus`);
    return createNoopBus(service);
  }
  return createRedisBus(url);
}
