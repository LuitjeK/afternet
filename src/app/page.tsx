import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { currentUserId } from "@/server/auth";
import { loadGame } from "@/server/game/load";

// The game client is one shell with hash-routed views (#galaxy, #comms …), so the comms dock
// and realtime subscriptions stay alive while you move between screens.
export default async function Home() {
  const userId = await currentUserId();
  if (!userId) redirect("/login");
  const snapshot = await loadGame(userId);
  if (!snapshot) redirect("/login?missing=1");
  return <Shell initial={snapshot} />;
}
