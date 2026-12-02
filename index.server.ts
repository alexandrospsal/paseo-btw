import type { PluginServerContext } from "@getpaseo/plugin/server";
import { ask, clear, shutdown, watch } from "./server/threads";
import { btwAsk, btwClear, btwWatch } from "./shared/contracts";

export default function contribute(server: PluginServerContext) {
  server.handle(btwAsk, ({ agentId, question }, { paseo }) => ({
    questionId: ask(paseo, agentId, question),
  }));

  server.handle(btwClear, async ({ agentId }, { paseo }) => ({
    cleared: await clear(paseo, agentId),
  }));

  server.handle(btwWatch, ({ agentId }, { push, signal }) => {
    const stop = watch(agentId, (questions) => {
      void push({ questions });
    });
    signal.addEventListener("abort", stop, { once: true });
  });

  return shutdown;
}
