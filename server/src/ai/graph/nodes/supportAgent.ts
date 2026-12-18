import { AIMessage, SystemMessage } from '@langchain/core/messages';
import { ToolNode } from '@langchain/langgraph/prebuilt';
import { env } from '../../../config/env.js';
import { createToolCallingModel } from '../../llm/chatModel.js';
import { modelOf, usageOf } from '../../llm/usage.js';
import { supportAgentSituation } from '../../prompts/supportAgent.js';
import { buildSupportSystemPrompt } from '../../prompts/supportAssistant.js';
import { supportTools } from '../../tools/supportTools.js';
import type { SupportStateType, SupportStateUpdate } from '../state.js';

/**
 * THE AGENT LOOP (the "ReAct" pattern: reason → act → observe → repeat):
 *
 *   supportAgent ──(tool_calls?)──► tools ──► supportAgent ──► … ──► verifyReply ──► END
 *
 * 1. supportAgent: the LLM sees the conversation + tool descriptions and either answers
 *    with text (done) or with `tool_calls` ("run get_order_status with ORD1001").
 * 2. tools (LangGraph's ToolNode): runs the requested tools and appends their results
 *    as ToolMessages.
 * 3. Back to supportAgent, which now sees the results and decides again.
 */

/** Loop guard: at most this many tool rounds per customer message. */
export const MAX_TOOL_ROUNDS = 4;

let toolModel: ReturnType<typeof createToolCallingModel> | undefined;

export async function supportAgent(state: SupportStateType): Promise<SupportStateUpdate> {
  toolModel ??= createToolCallingModel(supportTools);

  const situation = supportAgentSituation(state.intent, state.orderId);
  const prompt = buildSupportSystemPrompt(
    env.COMPANY_NAME,
    state.correction ? `${situation}\n\nCORRECTION: ${state.correction}` : situation,
  );
  const response = await toolModel.invoke([new SystemMessage(prompt), ...state.messages]);
  const wantsTools = (response.tool_calls?.length ?? 0) > 0;

  return {
    messages: [response],
    usage: usageOf(response),
    replyModel: modelOf(response),
    toolRounds: wantsTools ? state.toolRounds + 1 : state.toolRounds,
    correction: null,
  };
}

/** Runs whatever tools the last AI message asked for. Our tools never throw at the model. */
export const toolsNode = new ToolNode(supportTools);

/** CONDITIONAL EDGE after supportAgent. */
export function routeAfterAgent(state: SupportStateType): 'tools' | 'agentGaveUp' | 'verifyReply' {
  const last = state.messages.at(-1);
  const toolCalls = last && AIMessage.isInstance(last) ? (last.tool_calls?.length ?? 0) : 0;
  if (toolCalls === 0) return 'verifyReply'; // a final answer: check it before sending
  return state.toolRounds <= MAX_TOOL_ROUNDS ? 'tools' : 'agentGaveUp';
}

/** Too many tool rounds: stop and say so honestly, instead of looping (and spending) forever. */
export function agentGaveUp(): SupportStateUpdate {
  return {
    messages: [
      new AIMessage(
        "I'm sorry, I couldn't complete that check right now. Could you tell me a bit more, or would you like me to pass this to our support team?",
      ),
    ],
    replyModel: 'none',
  };
}
