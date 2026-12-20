import { Shell } from "@/components/Shell";

// Phase 2 prototype: the game client is one shell with hash-routed views (#galaxy, #comms …),
// so the comms dock and realtime subscriptions stay alive while you move between screens.
export default function Home() {
  return <Shell />;
}
