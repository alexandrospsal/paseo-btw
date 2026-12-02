import type { PluginClientContext } from "@getpaseo/plugin/client";
import { BtwPanel } from "./client/panel";
import { btwAsk } from "./shared/contracts";

const PANEL_ID = "btw";

export default function contribute(client: PluginClientContext) {
  const cleanups = [
    client.addAgentPanel({
      id: PANEL_ID,
      title: "btw",
      icon: "MessageCircleQuestion",
      locations: ["explorer", "workspace"],
      Component: BtwPanel,
    }),
    client.addSlashCommand({
      name: "btw",
      description: "Ask a side question without interrupting or adding to this conversation",
      argumentHint: "<question>",
      context: "agent",
      async onSubmit({ args, agent, rpc, openPanel }) {
        const question = args.trim();
        // a bare /btw just opens the panel
        if (question) await rpc(btwAsk, { agentId: agent.id, question });
        openPanel(PANEL_ID, { location: "explorer" });
      },
    }),
    client.addCommandCenterItem({
      id: "open-btw",
      title: "Open btw side questions",
      icon: "MessageCircleQuestion",
      keywords: ["btw", "side", "question", "ask"],
      context: "agent",
      onSelect({ openPanel }) {
        openPanel(PANEL_ID, { location: "explorer" });
      },
    }),
  ];
  return () => {
    for (const cleanup of cleanups) cleanup();
  };
}
