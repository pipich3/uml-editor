const params = new URLSearchParams(window.location.search);

export const API_URL: string = import.meta.env.VITE_API_URL ?? "http://localhost:3001";
export const WS_URL: string = import.meta.env.VITE_WS_URL ?? "ws://localhost:3001";
export const DIAGRAM_ID = params.get("d") ?? "demo";
export const CLIENT_ID = crypto.randomUUID();
export const DSL_DEBOUNCE_MS = 300;
