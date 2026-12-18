import { END, START, StateGraph } from '@langchain/langgraph';
import { ROUTES, routeByIntent } from './edges.js';
import { classifyIntent } from './nodes/classifyIntent.js';
import { escalation, faqAnswer, generalReply, orderSupport } from './nodes/replyNodes.js';
import { retrieveDocs } from './nodes/retrieveDocs.js';
import { SupportState } from './state.js';

/**
 * Wires the nodes together. This file only describes the SHAPE of the workflow;
 * the work itself happens in the node functions.
 *
 *   START → classifyIntent → (routeByIntent) → one reply node → END
 *   (the FAQ branch first searches the knowledge base: retrieveDocs → faqAnswer)
 */
function buildSupportGraph() {
  return (
    new StateGraph(SupportState)
      .addNode('classifyIntent', classifyIntent)
      .addNode('retrieveDocs', retrieveDocs)
      .addNode('faqAnswer', faqAnswer)
      .addNode('orderSupport', orderSupport)
      .addNode('escalation', escalation)
      .addNode('generalReply', generalReply)

      .addEdge(START, 'classifyIntent')
      // Listing the possible destinations lets LangGraph validate and draw the graph.
      .addConditionalEdges('classifyIntent', routeByIntent, [...ROUTES])
      .addEdge('retrieveDocs', 'faqAnswer')
      .addEdge('faqAnswer', END)
      .addEdge('orderSupport', END)
      .addEdge('escalation', END)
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
