/**
 * Quick manual check of the whole support agent (graph + LLM + tools) from the terminal.
 *   npm run llm:ping -w server
 *   npm run llm:ping -w server -- "Where is ORD1001?"
 *
 * Runs as the demo customer in a temporary conversation (deleted afterwards).
 */
import { setupCheckpointer } from '../ai/graph/checkpointer.js';
import { runAgentTurn } from '../ai/responder.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { conversationService } from '../modules/conversations/conversation.service.js';
import { DEMO_CUSTOMER_ID as DEMO_USER_ID } from './demoAccounts.js';

const question = process.argv[2] ?? 'Hi! What can you help me with?';

console.log(`Model: ${env.LLM_MODEL} (fallbacks: ${env.LLM_FALLBACK_MODELS.join(', ') || 'none'})`);
console.log(`You:   ${question}\n`);

await connectDB();
await setupCheckpointer();
const conversation = await conversationService.create(DEMO_USER_ID);
try {
  const reply = await runAgentTurn(question, [], {
    userId: DEMO_USER_ID,
    conversationId: conversation.id,
  });
  console.log(`Bot:   ${reply.text}\n`);
  if (reply.waitingFor) console.log('Paused, waiting for:', reply.waitingFor);
  console.log(reply.metadata);
} finally {
  await conversationService.remove(DEMO_USER_ID, conversation.id);
  await disconnectDB();
}
