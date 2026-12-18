import { END, START, StateGraph } from '@langchain/langgraph';
import { ROUTES, routeByIntent } from './edges.js';
import { classifyIntent } from './nodes/classifyIntent.js';
import { faqAnswer, generalReply } from './nodes/replyNodes.js';
import { retrieveDocs } from './nodes/retrieveDocs.js';
import { routeAfterVerify, verifyReply } from './nodes/verifyReply.js';
import { agentGaveUp, routeAfterAgent, supportAgent, toolsNode } from './nodes/supportAgent.js';
import { SupportState } from './state.js';

/**
 * Wires the nodes together. This file only describes the SHAPE of the workflow;
 * the work itself happens in the node functions.
 *
 *   START → classifyIntent ─┬─ FAQ ───────────────► retrieveDocs → faqAnswer → END
 *                           ├─ orders / payment / human ─► supportAgent ⇄ tools → verifyReply → END
 *                           └─ everything else ──────► generalReply → END
 */
function buildSupportGraph() {
  return (
    new StateGraph(SupportState)
      .addNode('classifyIntent', classifyIntent)
      .addNode('retrieveDocs', retrieveDocs)
      .addNode('faqAnswer', faqAnswer)
      .addNode('supportAgent', supportAgent)
      .addNode('tools', toolsNode)
      .addNode('agentGaveUp', agentGaveUp)
      .addNode('verifyReply', verifyReply)
      .addNode('generalReply', generalReply)

      .addEdge(START, 'classifyIntent')
      // Listing the possible destinations lets LangGraph validate and draw the graph.
      .addConditionalEdges('classifyIntent', routeByIntent, [...ROUTES])
      .addEdge('retrieveDocs', 'faqAnswer')
      .addEdge('faqAnswer', END)
      // The agent loop: after tools run, go back to the agent with their results.
      .addConditionalEdges('supportAgent', routeAfterAgent, ['tools', 'agentGaveUp', 'verifyReply'])
      .addConditionalEdges('verifyReply', routeAfterVerify, ['supportAgent', END])
      .addEdge('tools', 'supportAgent')
      .addEdge('agentGaveUp', END)
      .addEdge('generalReply', END)

      // compile() checks the wiring (e.g. no node without a way out) and returns a runnable.
      .compile()
  );
}

/** Compiled once at startup, reused for every request (compiling is not free). */
let supportGraph: ReturnType<typeof buildSupportGraph> | undefined;

export function getSupportGraph() {
  supportGraph ??= buildSupportGraph();
  return supportGraph;
}
