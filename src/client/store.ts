import { emptyState, type JourneyState } from "../domain/types.ts";

const KEY = "human-hud-demo";

export type Store = {
  load(): Promise<JourneyState>;
  save(state: JourneyState): Promise<void>;
};

export const demoStore: Store = {
  async load() {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyState();
    try {
      return JSON.parse(raw) as JourneyState;
    } catch {
      return emptyState();
    }
  },
  async save(state) {
    localStorage.setItem(KEY, JSON.stringify(state));
  },
};

export const localStore: Store = {
  async load() {
    const r = await fetch("/api/state");
    if (!r.ok) throw new Error("Local store unavailable");
    return (await r.json()) as JourneyState;
  },
  async save(state) {
    const r = await fetch("/api/state", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(state),
    });
    if (!r.ok) throw new Error("Local store write failed");
  },
};

export function isLocal(): boolean {
  return document.documentElement.dataset.deploy === "local";
}

export function activeStore(): Store {
  return isLocal() ? localStore : demoStore;
}
