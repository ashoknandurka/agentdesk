/**
 * Quick manual check of the whole support agent (graph + LLM) from the terminal.
 *   npm run llm:ping -w server
 *   npm run llm:ping -w server -- "Your own question here"
 */
import { env } from '../config/env.js';
import { generateReply } from '../ai/responder.js';

const question = process.argv[2] ?? 'Hi! What can you help me with?';

console.log(`Model: ${env.LLM_MODEL} (fallbacks: ${env.LLM_FALLBACK_MODELS.join(', ') || 'none'})`);
console.log(`You:   ${question}\n`);

const reply = await generateReply([{ role: 'user', content: question }]);
console.log(`Bot:   ${reply.text}\n`);
console.log(reply.metadata);
