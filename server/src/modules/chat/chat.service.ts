import { getWaitingFor, runAgentTurn } from '../../ai/responder.js';
import { env } from '../../config/env.js';
import { conversationRepository } from '../conversations/conversation.repository.js';
import {
  DEFAULT_TITLE,
  getOwnedConversation,
  toPublicConversation,
} from '../conversations/conversation.service.js';
import type { Conversation, Message } from '../conversations/conversation.types.js';

const TITLE_MAX_LENGTH = 60;

function titleFrom(text: string): string {
  const oneLine = text.replace(/\s+/g, ' ');
  return oneLine.length > TITLE_MAX_LENGTH ? oneLine.slice(0, TITLE_MAX_LENGTH - 1) + '…' : oneLine;
}

export interface SendMessageResult {
  userMessage: Message;
  /** null while a human support agent handles the conversation (the AI stays quiet). */
  assistantMessage: Message | null;
  conversation: Conversation;
}

/**
 * One chat turn:
 *   1. check the conversation belongs to this user
 *   2. is the agent paused?
 *        - waiting for a human support agent → just save the message (no AI reply)
 *        - waiting for a confirmation → a new message cancels that proposal
 *   3. run the agent (it remembers the conversation through its checkpoint)
 *   4. only if that worked, save the whole turn in ONE transaction
 */
export async function sendMessage(
  userId: string,
  conversationId: string,
  text: string,
): Promise<SendMessageResult> {
  const conversation = await getOwnedConversation(userId, conversationId);
  const receivedAt = new Date();
  const context = { userId, conversationId };
  const newTitle = conversation.title === DEFAULT_TITLE ? titleFrom(text) : undefined;

  const waitingFor = await getWaitingFor(context);

  if (waitingFor?.type === 'human_handoff') {
    const userMessage = await conversationRepository.saveMessage({
      conversationId,
      role: 'user',
      content: text,
      createdAt: receivedAt,
    });
    return {
      userMessage,
      assistantMessage: null,
      conversation: toPublicConversation(await getOwnedConversation(userId, conversationId)),
    };
  }

  if (waitingFor?.type === 'confirm_action') {
    // The customer typed instead of pressing a button: the graph starts a fresh turn
    // (the pause is dropped), so the old buttons must stop working too.
    await conversationRepository.expirePendingActions(conversationId);
  }

  // Our own history is only used if the agent has no saved state for this thread yet.
  const history = await conversationRepository.listRecentMessages(
    conversationId,
    env.CHAT_HISTORY_LIMIT - 1,
  );
  const turn = await runAgentTurn(text, history, context);

  const { userMessage, assistantMessage } = await conversationRepository.saveTurn({
    conversationId,
    userText: text,
    userCreatedAt: receivedAt,
    assistantText: turn.text,
    assistantMetadata: turn.metadata,
    assistantSources: turn.sources,
    assistantAction:
      turn.waitingFor?.type === 'confirm_action' ? turn.waitingFor.action : undefined,
    newTitle,
  });

  // The agent created a ticket and paused: a human support agent takes over this chat.
  if (turn.waitingFor?.type === 'human_handoff') {
    await conversationRepository.setStatus(conversationId, 'escalated');
  } else if (conversation.status === 'escalated') {
    await conversationRepository.setStatus(conversationId, 'active'); // e.g. checkpoint expired
  }

  // Read it again so we return the latest title, status and updatedAt.
  const updated = toPublicConversation(await getOwnedConversation(userId, conversationId));
  return { userMessage, assistantMessage, conversation: updated };
}
