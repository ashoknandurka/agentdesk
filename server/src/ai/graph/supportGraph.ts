import { Command, END, START, StateGraph, type BaseCheckpointSaver } from '@langchain/langgraph';
import { logger } from '../../config/logger.js';
import { getCheckpointer } from './checkpointer.js';
import { INTENT_ROUTES, routeAfterWorkflow, routeByIntent } from './edges.js';
import { classifyIntent } from './nodes/classifyIntent.js';
import { confirmAction, executeAction, humanHandoff } from './nodes/humanInTheLoop.js';
import { faqAnswer, fallbackReply, generalReply, handbackReply } from './nodes/replyNodes.js';
import { retrieveDocs } from './nodes/retrieveDocs.js';
import { startTurn } from './nodes/startTurn.js';
import { SupportState } from './state.js';
import { buildWorkflows } from './workflows.js';

/**
 * The main graph. This file only describes the SHAPE of the workflow; the work happens
 * in the nodes.
 *
 *   START → startTurn → classifyIntent ─┬─ FAQ ─────► retrieveDocs → faqAnswer ─────────────► END
 *                                       ├─ chit-chat ► generalReply ────────────────────────► END
 *                                       └─ order / returns / payment / escalation workflow
 *                                              (subgraph: agent ⇄ tools → verifyReply)
 *                                                   │
 *                                                   ├─ pendingAction ► confirmAction ⏸ ► executeAction ► END
 *                                                   ├─ handoffTicket ► humanHandoff ⏸ ► handbackReply ► END
 *                                                   └──────────────────────────────────────────────────► END
 *
 *   ⏸ = interrupt: the run pauses and is resumed later with Command({ resume }).
 *   If an AI node still fails after its retries, its errorHandler jumps to fallbackReply.
 */

/** LLM nodes: retry brief failures once, then fall back to a safe reply. */
const AI_NODE_POLICY = {
  retryPolicy: { maxAttempts: 2, initialInterval: 500 },
  errorHandler: (_state: unknown, failure: { node: string; error: Error }) => {
    logger.error(
      { node: failure.node, err: failure.error },
      'AI node failed; using fallback reply',
    );
    return new Command({ goto: 'fallbackReply' });
  },
  ends: ['fallbackReply'],
};

export function buildSupportGraph(checkpointer?: BaseCheckpointSaver) {
  const workflows = buildWorkflows();

  return (
    new StateGraph(SupportState)
      .addNode('startTurn', startTurn)
      .addNode('classifyIntent', classifyIntent) // never throws: falls back to GENERAL
      .addNode('retrieveDocs', retrieveDocs) // never throws: sets retrievalFailed
      .addNode('faqAnswer', faqAnswer, AI_NODE_POLICY)
      .addNode('generalReply', generalReply, AI_NODE_POLICY)
      .addNode('orderWorkflow', workflows.orderWorkflow, AI_NODE_POLICY)
      .addNode('returnsWorkflow', workflows.returnsWorkflow, AI_NODE_POLICY)
      .addNode('paymentWorkflow', workflows.paymentWorkflow, AI_NODE_POLICY)
      .addNode('escalationWorkflow', workflows.escalationWorkflow, AI_NODE_POLICY)
      .addNode('confirmAction', confirmAction)
      .addNode('executeAction', executeAction)
      .addNode('humanHandoff', humanHandoff)
      .addNode('handbackReply', handbackReply, AI_NODE_POLICY)
      .addNode('fallbackReply', fallbackReply)

      .addEdge(START, 'startTurn')
      .addEdge('startTurn', 'classifyIntent')
      // Listing the possible destinations lets LangGraph validate and draw the graph.
      .addConditionalEdges('classifyIntent', routeByIntent, [...INTENT_ROUTES])
      .addEdge('retrieveDocs', 'faqAnswer')
      .addEdge('faqAnswer', END)
      .addEdge('generalReply', END)
      .addConditionalEdges('orderWorkflow', routeAfterWorkflow, [
        'confirmAction',
        'humanHandoff',
        END,
      ])
      .addConditionalEdges('returnsWorkflow', routeAfterWorkflow, [
        'confirmAction',
        'humanHandoff',
        END,
      ])
      .addConditionalEdges('paymentWorkflow', routeAfterWorkflow, [
        'confirmAction',
        'humanHandoff',
        END,
      ])
      .addConditionalEdges('escalationWorkflow', routeAfterWorkflow, [
        'confirmAction',
        'humanHandoff',
        END,
      ])
      .addEdge('confirmAction', 'executeAction')
      .addEdge('executeAction', END)
      .addEdge('humanHandoff', 'handbackReply')
      .addEdge('handbackReply', END)
      .addEdge('fallbackReply', END)

      // The checkpointer saves the state per thread (= conversation) after each run.
      .compile({ checkpointer })
  );
}

/** Compiled once, reused for every request (compiling is not free). */
let supportGraph: ReturnType<typeof buildSupportGraph> | undefined;

export function getSupportGraph() {
  supportGraph ??= buildSupportGraph(getCheckpointer());
  return supportGraph;
}
