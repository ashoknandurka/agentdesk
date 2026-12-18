import { ToolMessage } from '@langchain/core/messages';
import type { ToolRunnableConfig } from '@langchain/core/tools';
import { Command } from '@langchain/langgraph';
import { z, ZodError } from 'zod';
import { logger } from '../../config/logger.js';
import { AppError } from '../../utils/AppError.js';
import { objectIdSchema } from '../../utils/ids.js';

/**
 * Shared plumbing for every tool.
 *
 * 1. WHO is asking comes from the server, never from the LLM.
 *    responder.ts runs the graph with `configurable: { userId, conversationId }`.
 *    LangGraph passes that config to every node and tool. Tool INPUT schemas never
 *    contain a userId, so the model has no way to act as another customer.
 *
 * 2. Tools never throw at the model. Expected problems (order not found, invalid order
 *    number) become a short `{ error }` result the model can explain to the customer.
 *    Unexpected ones (database down) are logged, and the model only sees a generic
 *    message: internal details never reach the LLM or the customer.
 */

const toolContextSchema = z.object({ userId: objectIdSchema, conversationId: objectIdSchema });
export type ToolContext = z.infer<typeof toolContextSchema>;

export function getToolContext(config: ToolRunnableConfig): ToolContext {
  const parsed = toolContextSchema.safeParse(config.configurable);
  // A programming error, not something the model did: fail loudly.
  if (!parsed.success) throw new Error('Tool called without an authenticated user context');
  return parsed.data;
}

/**
 * Extra data attached to a tool result that is NOT sent to the model
 * (LangChain's "content_and_artifact" format). Our code reads it after the run.
 */
export interface ToolArtifact {
  ok: boolean;
}
export type ToolResult = [content: string, artifact: ToolArtifact];

export async function runTool(name: string, body: () => Promise<unknown>): Promise<ToolResult> {
  try {
    return [JSON.stringify(await body()), { ok: true }];
  } catch (error) {
    if (error instanceof AppError && error.statusCode < 500) {
      return [JSON.stringify({ error: error.message }), { ok: false }];
    }
    if (error instanceof ZodError) {
      return [
        JSON.stringify({ error: error.issues[0]?.message ?? 'Invalid input' }),
        { ok: false },
      ];
    }
    logger.error({ err: error, tool: name }, 'Tool failed');
    return [
      JSON.stringify({
        error: 'A temporary system problem prevented this check. Do not guess the answer.',
      }),
      { ok: false },
    ];
  }
}

/**
 * For tools that must also CHANGE THE GRAPH STATE (not just answer the model):
 * returns a Command that writes `update` into the state together with the usual
 * ToolMessage. Used to flag "this needs the customer's confirmation" or "hand this
 * conversation to a human"; nodes after the agent act on those flags.
 */
export function resultWithStateUpdate(
  config: ToolRunnableConfig,
  name: string,
  [content, artifact]: ToolResult,
  update: Record<string, unknown>,
): Command {
  const toolCallId = config.toolCall?.id;
  if (!toolCallId) throw new Error(`${name} was called outside of a tool call`);
  return new Command({
    update: {
      ...(artifact.ok ? update : {}),
      messages: [new ToolMessage({ content, artifact, tool_call_id: toolCallId, name })],
    },
  });
}
