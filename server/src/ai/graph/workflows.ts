import { AIMessage, SystemMessage } from '@langchain/core/messages';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { END, START, StateGraph } from '@langchain/langgraph';
import { ToolNode } from '@langchain/langgraph/prebuilt';
import { env } from '../../config/env.js';
import { createToolCallingModel } from '../llm/chatModel.js';
import { modelOf, usageOf } from '../llm/usage.js';
import { supportAgentSituation } from '../prompts/supportAgent.js';
import { buildSupportSystemPrompt } from '../prompts/supportAssistant.js';
import { TOOLSETS } from '../tools/supportTools.js';
import { agentContext } from './messages.js';
import { routeAfterVerify, verifyReply } from './nodes/verifyReply.js';
import { SupportState, type SupportStateType, type SupportStateUpdate } from './state.js';

/**
 * WORKFLOWS: one small agent graph per kind of problem.
 *
 *   agent ──(tool_calls?)──► tools ──► agent ──► … ──► verifyReply ──► END
 *                                                       └─(invented ticket?)─► agent (once)
 *
 * They all share the same loop, built by `buildAgentWorkflow`, but each gets its own
 * toolset (least privilege). Each one is compiled as a SUBGRAPH and added to the main
 * graph as a single node, which keeps the main graph readable.
 */

/** Loop guard: at most this many tool rounds per customer message. */
export const MAX_TOOL_ROUNDS = 4;

/** Too many tool rounds: stop and say so honestly, instead of looping (and spending) forever. */
function agentGaveUp(): SupportStateUpdate {
  return {
    messages: [
      new AIMessage(
        "I'm sorry, I couldn't complete that check right now. Could you tell me a bit more, or would you like me to pass this to our support team?",
      ),
    ],
    replyModel: 'none',
  };
}

function buildAgentWorkflow(tools: StructuredToolInterface[]) {
  const model = createToolCallingModel(tools);

  /** The LLM sees the conversation + this workflow's tools and decides what to do next. */
  async function agent(state: SupportStateType): Promise<SupportStateUpdate> {
    const situation = supportAgentSituation(state.intent, state.orderId);
    const prompt = buildSupportSystemPrompt(
      env.COMPANY_NAME,
      state.correction ? `${situation}\n\nCORRECTION: ${state.correction}` : situation,
    );
    const response = await model.invoke([
      new SystemMessage(prompt),
      ...agentContext(state.messages),
    ]);
    const wantsTools = (response.tool_calls?.length ?? 0) > 0;
    return {
      messages: [response],
      usage: usageOf(response),
      replyModel: modelOf(response),
      toolRounds: wantsTools ? state.toolRounds + 1 : state.toolRounds,
      correction: null,
    };
  }

  function routeAfterAgent(state: SupportStateType): 'tools' | 'agentGaveUp' | 'verifyReply' {
    const last = state.messages.at(-1);
    const toolCalls = last && AIMessage.isInstance(last) ? (last.tool_calls?.length ?? 0) : 0;
    if (toolCalls === 0) return 'verifyReply'; // a final answer: check it before sending
    return state.toolRounds <= MAX_TOOL_ROUNDS ? 'tools' : 'agentGaveUp';
  }

  return (
    new StateGraph(SupportState)
      .addNode('agent', agent)
      // Runs the requested tools. A tool the model wasn't given is rejected with an error.
      .addNode('tools', new ToolNode(tools))
      .addNode('verifyReply', verifyReply)
      .addNode('agentGaveUp', agentGaveUp)
      .addEdge(START, 'agent')
      .addConditionalEdges('agent', routeAfterAgent, ['tools', 'agentGaveUp', 'verifyReply'])
      .addEdge('tools', 'agent')
      .addConditionalEdges('verifyReply', routeAfterVerify, ['agent', END])
      .addEdge('agentGaveUp', END)
      // No checkpointer here: a subgraph uses its parent's automatically.
      .compile()
  );
}

/** Built once at startup. Keys are the node names in the main graph. */
export function buildWorkflows() {
  return {
    orderWorkflow: buildAgentWorkflow(TOOLSETS.order),
    returnsWorkflow: buildAgentWorkflow(TOOLSETS.returns),
    paymentWorkflow: buildAgentWorkflow(TOOLSETS.payment),
    escalationWorkflow: buildAgentWorkflow(TOOLSETS.escalation),
  };
}
export type WorkflowName = keyof ReturnType<typeof buildWorkflows>;
