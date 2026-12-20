// The shape the server sends to the browser. Only what this player is allowed to know.
import type { Levels } from "./config";
import type { Amounts } from "./economy";

export type KnowledgeState = "detected" | "scanned" | "surveyed";

export interface Snapshot {
  serverNow: number;
  me: { id: string; alias: string; bio: string; reputation: number; title: string; joined: string; org: { id: string; tag: string; name: string } | null };
  planet: { id: string; name: string; systemId: string; systemName: string; slot: number; renamed: boolean };
  stock: Amounts;
  stockAt: number;
  levels: Levels;
  tech: Record<string, number>;
  queues: { id: string; kind: "building" | "research" | "probe"; target: string; targetLevel: number; startedAt: number; finishesAt: number }[];
  probes: { id: string; name: string; status: "docked" | "in_flight" }[];
  probesLost: number;
  missions: { id: string; kind: "scan" | "survey" | "investigate"; targetId: string; label: string; systemId: string; probe: string; launchedAt: number; arrivesAt: number }[];
  reports: { id: string; kind: string; title: string; body: string; decoded?: string; reward: Partial<Amounts>; probeLost: boolean; isFirst: boolean; at: number; location: string; discoveryId?: string }[];
  map: {
    systems: { id: string; name: string; x: number; y: number; star: string; region: string; state: KnowledgeState | "unknown"; charted: boolean; storm: boolean }[];
    lanes: [string, string][];
    planets: { id: string; systemId: string; name: string; kind: string; state: KnowledgeState; owner?: string }[];
    signals: { id: string; systemId: string; label: string; strength: number; state: KnowledgeState; fading: boolean }[];
  };
  homeSystem: string;
  universeDay: number;
  archive: { id: number; kind: string; text: string; at: number }[];
  notifications: { id: number; text: string; at: number; read: boolean }[];
  journal: { discoveryId: string; title: string; isFirst: boolean; at: number; location: string }[];
  players: { id: string; alias: string; reputation: number; org?: string; lastSeen: number }[];
  channels: { id: string; kind: "public" | "org" | "dm"; label: string; unread: number }[];
  messages: Record<string, { id: number; at: number; from?: string; text: string; card?: { title: string; location: string } }[]>;
  orgs: { id: string; tag: string; name: string; description: string; founder: string; members: string[]; createdAt: number }[];
  fragmentsFound: number;
  lastVisit: number;
}
