/**
 * Prints the support graph as a Mermaid diagram.
 *   npm run graph:draw -w server
 * Paste the output into https://mermaid.live (or a Markdown file) to see it.
 */
import { getSupportGraph } from '../ai/graph/supportGraph.js';

const graph = await getSupportGraph().getGraphAsync();
console.log(graph.drawMermaid());
