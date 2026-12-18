/**
 * Watch the graph run, node by node: the "execution lifecycle".
 *
 *   npm run graph:trace -w server -- "Where is ORD1001?"
 *   npm run graph:trace -w server -- "Please cancel ORD1003" "!confirm"
 *
 * Each argument is one customer turn. "!confirm" / "!decline" RESUME a paused graph
 * (like pressing the buttons). Runs as the demo customer in a temporary conversation.
 */
import { HumanMessage } from '@langchain/core/messages';
import { Command } from '@langchain/langgraph';
import { setupCheckpointer } from '../ai/graph/checkpointer.js';
import { getSupportGraph } from '../ai/graph/supportGraph.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { conversationService } from '../modules/conversations/conversation.service.js';
import { DEMO_CUSTOMER_ID as DEMO_USER_ID } from './demoAccounts.js';

const turns = process.argv.slice(2);
if (turns.length === 0) turns.push('Where is ORD1001?');

/** A one-line summary of what a node changed. */
function describe(update: Record<string, unknown>): string {
  return Object.entries(update)
    .map(([key, value]) => {
      if (key === 'messages' && Array.isArray(value)) {
        return `messages +${value.length} [${value
          .map(
            (m: {
              type?: string;
              text?: string;
              tool_calls?: { name: string }[];
              name?: string;
            }) =>
              m.tool_calls?.length
                ? `ai→ ${m.tool_calls.map((c) => c.name).join(', ')}`
                : m.type === 'tool'
                  ? `tool(${m.name})`
                  : m.type === 'remove'
                    ? 'remove'
                    : `${m.type}: "${(m.text ?? '').slice(0, 50)}…"`,
          )
          .join(' | ')}]`;
      }
      if (key === 'usage' || key === 'retrievedChunks') return null;
      return `${key}=${JSON.stringify(value)?.slice(0, 60)}`;
    })
    .filter(Boolean)
    .join('  ');
}

await connectDB();
await setupCheckpointer();
const graph = getSupportGraph();
const conversation = await conversationService.create(DEMO_USER_ID);
const config = {
  configurable: {
    thread_id: conversation.id,
    userId: DEMO_USER_ID,
    conversationId: conversation.id,
  },
  durability: 'exit' as const,
};

try {
  for (const turn of turns) {
    const resume = turn === '!confirm' || turn === '!decline';
    console.log(
      `\n━━━ ${resume ? `RESUME with { decision: "${turn.slice(1)}" }` : `CUSTOMER: ${turn}`}`,
    );
    const input = resume
      ? new Command({ resume: { decision: turn.slice(1) } })
      : { messages: [new HumanMessage(turn)] };

    // stream() yields after every node. subgraphs: true also shows steps INSIDE a workflow.
    const stream = await graph.stream(input, { ...config, streamMode: 'updates', subgraphs: true });
    for await (const [namespace, chunk] of stream) {
      const inside = namespace.length
        ? `  ${namespace.map((n) => n.split(':')[0]).join('/')} › `
        : '';
      for (const [node, update] of Object.entries(chunk as Record<string, unknown>)) {
        if (node === '__interrupt__') {
          const value = (update as { value: unknown }[])[0]?.value;
          console.log(`  ⏸  INTERRUPT: ${JSON.stringify(value)}`);
        } else {
          console.log(
            `${inside || '  '}${node.padEnd(14)} ${describe((update ?? {}) as Record<string, unknown>)}`,
          );
        }
      }
    }

    const snapshot = await graph.getState(config);
    console.log(
      `  → saved state: ${snapshot.values.messages.length} messages, next = [${snapshot.next.join(', ')}]${snapshot.next.length ? ' (paused)' : ' (finished)'}`,
    );
  }

  let checkpoints = 0;
  for await (const checkpoint of graph.getStateHistory(config)) if (checkpoint) checkpoints++;
  console.log(
    `\nCheckpoints saved for this thread: ${checkpoints} (one per run, because durability = "exit")`,
  );
} finally {
  await conversationService.remove(DEMO_USER_ID, conversation.id);
  await disconnectDB();
}
