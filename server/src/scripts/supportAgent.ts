/**
 * Plays the HUMAN SUPPORT AGENT from the terminal (until the dashboard in Phase 11).
 *
 *   npm run support:agent -w server -- list
 *   npm run support:agent -w server -- reply TKT-100001 "Hi Priya, I can see the double charge…"
 *   npm run support:agent -w server -- handback TKT-100001
 */
import { connectDB, disconnectDB } from '../config/db.js';
import { handBackToAssistant, postAgentReply } from '../modules/support/handoff.service.js';
import { TicketModel } from '../modules/tickets/ticket.model.js';

const [command, ticketNumber, ...rest] = process.argv.slice(2);
await connectDB();
try {
  if (command === 'list') {
    const tickets = await TicketModel.find({ status: { $in: ['open', 'in_progress'] } })
      .sort({ createdAt: -1 })
      .lean();
    for (const t of tickets)
      console.log(`${t.ticketNumber}  ${t.status.padEnd(11)} ${t.priority.padEnd(6)} ${t.subject}`);
    if (tickets.length === 0) console.log('No open tickets.');
  } else if (command === 'reply' && ticketNumber && rest.length > 0) {
    await postAgentReply(ticketNumber, rest.join(' '));
    console.log(`✅ Reply posted to the conversation of ${ticketNumber}`);
  } else if (command === 'handback' && ticketNumber) {
    const message = await handBackToAssistant(ticketNumber, rest.join(' ') || undefined);
    console.log(`✅ ${ticketNumber} resolved; the assistant said: "${message.content}"`);
  } else {
    console.log('Usage: list | reply <TKT-…> "<text>" | handback <TKT-…> [note]');
  }
} finally {
  await disconnectDB();
}
