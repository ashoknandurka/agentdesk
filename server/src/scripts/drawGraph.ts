/**
 * Prints the support graph as a Mermaid diagram.
 *   npm run graph:draw -w server            (main graph)
 *   npm run graph:draw -w server -- --xray  (also shows inside each workflow subgraph)
 * Paste the output into https://mermaid.live (or a Markdown file) to see it.
 */
import { buildSupportGraph } from '../ai/graph/supportGraph.js';

// Drawing doesn't need a database, so build the graph without a checkpointer.
const graph = await buildSupportGraph().getGraphAsync({ xray: process.argv.includes('--xray') });
console.log(graph.drawMermaid());
