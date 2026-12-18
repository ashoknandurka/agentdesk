/**
 * AI QUALITY EVALUATION with the REAL models (Gemini + Voyage). Unlike the tests, the
 * results are scores, not pass/fail: LLM output varies, so we measure how often it's right.
 *
 *   npm run eval:setup -w server        (once: demo data + policy documents in agentdesk_eval)
 *   npm run eval -w server              (all suites; writes evals/report.md)
 *   npm run eval -w server -- intents   (one suite: intents | retrieval | answers)
 *   npm run eval -w server -- --no-judge
 *
 * Runs in its own database (agentdesk_eval): it creates conversations and tickets, and
 * must never touch your development data. Uses free-tier quota: ~70 LLM calls per full run.
 */
import { HumanMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { setupCheckpointer } from '../ai/graph/checkpointer.js';
import { routeByIntent } from '../ai/graph/edges.js';
import { classifyIntent } from '../ai/graph/nodes/classifyIntent.js';
import type { SupportStateType } from '../ai/graph/state.js';
import { getSupportGraph } from '../ai/graph/supportGraph.js';
import { addUsage, NO_USAGE, type LlmUsage } from '../ai/llm/usage.js';
import { searchKnowledgeBase, warmQueryCache } from '../ai/rag/retriever.js';
import { runAgentTurn, type AgentTurnResult } from '../ai/responder.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { conversationRepository } from '../modules/conversations/conversation.repository.js';
import { DocumentChunkModel } from '../modules/documents/documentChunk.model.js';
import { DEMO_CUSTOMER_ID } from '../scripts/demoAccounts.js';
import { seedDemoData } from '../scripts/demoData.js';
import {
  ANSWER_CASES,
  INTENT_CASES,
  RETRIEVAL_CASES,
  type AnswerCase,
  type RetrievalCase,
} from './dataset.js';
import { judgeReply } from './judge.js';

// ------------------------------------------------------------------ settings

/**
 * Paid-tier prices of LLM_MODEL in USD per 1M tokens, to estimate what a production
 * deployment would cost (the free tier costs nothing). Source: ai.google.dev/gemini-api/
 * docs/pricing, checked 2026-12-19 for gemini-3.1-flash-lite. Update when you change model.
 */
const PRICE_PER_M = { input: 0.25, output: 1.5 };
/** Assumption for "cost per 1,000 conversations". */
const TURNS_PER_CONVERSATION = 4;
/** Pause between LLM-heavy cases, to stay under free-tier requests-per-minute limits. */
const DELAY_MS = Number(process.env.EVAL_DELAY_MS ?? 2500);

const args = process.argv.slice(2);
const ALL_SUITES = ['intents', 'retrieval', 'answers'] as const;
type Suite = (typeof ALL_SUITES)[number];
const requested = ALL_SUITES.filter((s) => args.includes(s));
const suites: readonly Suite[] = requested.length > 0 ? requested : ALL_SUITES;
const useJudge = !args.includes('--no-judge');

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const pct = (n: number, total: number) => (total ? `${Math.round((n / total) * 100)}%` : 'n/a');
const usd = (usage: LlmUsage) =>
  (usage.inputTokens * PRICE_PER_M.input + usage.outputTokens * PRICE_PER_M.output) / 1_000_000;
const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0;
};
const report: string[] = [];
const out = (line = '') => {
  console.log(line);
  report.push(line);
};

// ------------------------------------------------------------------ 1. intents

function emptyState(messages: BaseMessage[]): SupportStateType {
  return {
    messages,
    intent: null,
    orderId: null,
    searchQuery: null,
    retrievedChunks: [],
    retrievalFailed: false,
    toolRounds: 0,
    correction: null,
    verifyAttempts: 0,
    pendingAction: null,
    handoffTicket: null,
    actionResult: null,
    replyModel: 'none',
    usage: NO_USAGE,
  };
}

async function evalIntents() {
  out('## 1. Intent classification\n');
  out('| | Message | Expected | Got |');
  out('|---|---|---|---|');
  let correct = 0;
  for (const testCase of INTENT_CASES) {
    const result = await classifyIntent(emptyState(testCase.conversation));
    const intentOk = result.intent === testCase.expected;
    const orderOk =
      testCase.expectedOrderId === undefined || result.orderId === testCase.expectedOrderId;
    if (intentOk && orderOk) correct++;
    const message = testCase.conversation.at(-1)?.text.replaceAll('|', '/') ?? '';
    const expected = `${testCase.expected}${testCase.expectedOrderId ? ` (${testCase.expectedOrderId})` : ''}`;
    out(
      `| ${intentOk && orderOk ? '✅' : '❌'} | ${message.slice(0, 70)} | ${expected} | ${result.intent}${result.orderId ? ` (${result.orderId})` : ''} |`,
    );
    await sleep(DELAY_MS / 2);
  }
  out(`\n**Accuracy: ${correct}/${INTENT_CASES.length} (${pct(correct, INTENT_CASES.length)})**\n`);
  return { correct, total: INTENT_CASES.length };
}

// ------------------------------------------------------------------ 2. retrieval

interface SearchAttempt {
  testCase: RetrievalCase;
  /** What was sent to the vector search; null = the pipeline did not search at all. */
  query: string | null;
  intent?: string;
  /** Routed to an order workflow (it uses the order tools, not the policies): not scored. */
  workflow?: boolean;
}

/** Scores one set of searches: ranking metrics for answerable questions, leaks for off-topic. */
async function scoreRetrieval(attempts: SearchAttempt[], showRewrite: boolean) {
  // One embeddings request for all queries (Voyage free tier: 3 requests/minute).
  await warmQueryCache(attempts.flatMap((a) => (a.query ? [a.query] : [])));

  out(
    showRewrite
      ? '| | Customer message | Intent → search query | Expected | Rank | Score |'
      : '| | Question | Expected | Rank | Score | Top result |',
  );
  out('|---|---|---|---|---|---|');
  let hit1 = 0;
  let hitK = 0;
  let usable = 0;
  let reciprocalRanks = 0;
  let falsePositives = 0;
  const scored = attempts.filter((a) => !a.workflow);
  const positives = scored.filter((a) => a.testCase.expectedFile).length;
  const negatives = scored.length - positives;
  const positiveScores: number[] = [];
  const negativeScores: number[] = [];

  const workflows = attempts.filter((a) => a.workflow);
  for (const { testCase, query, intent, workflow } of attempts) {
    if (workflow) {
      out(
        `| ↪ | ${testCase.query} | ${intent} → handled by a workflow | ${testCase.expectedFile ?? '(nothing)'} | - | - |`,
      );
      continue;
    }
    const results = query ? await searchKnowledgeBase(query) : [];
    const top = results[0]?.metadata;
    const second = showRewrite
      ? `${intent} → ${query ?? '(no search)'}`.replaceAll('|', '/')
      : testCase.query;
    const last = showRewrite ? '' : ` ${top ? `${top.fileName} (${top.score.toFixed(3)})` : '-'} |`;
    const lead = showRewrite ? `${testCase.query} | ${second}` : second;

    if (!testCase.expectedFile) {
      const best = top?.score ?? 0;
      negativeScores.push(best);
      const leaked = best >= env.RAG_MIN_SCORE;
      if (leaked) falsePositives++;
      out(
        `| ${leaked ? '❌' : '✅'} | ${lead} | (nothing) | - | ${top ? best.toFixed(3) : '-'} |${last}`,
      );
      continue;
    }

    const index = results.findIndex((r) => r.metadata.fileName === testCase.expectedFile);
    const score = index >= 0 ? results[index]!.metadata.score : 0;
    if (index === 0) hit1++;
    if (index >= 0) {
      hitK++;
      reciprocalRanks += 1 / (index + 1);
      positiveScores.push(score);
    }
    const ok = index >= 0 && score >= env.RAG_MIN_SCORE;
    if (ok) usable++;
    out(
      `| ${ok ? '✅' : '❌'} | ${lead} | ${testCase.expectedFile} | ${index >= 0 ? index + 1 : 'missing'} | ${index >= 0 ? score.toFixed(3) : '-'} |${last}`,
    );
  }

  const mrr = reciprocalRanks / positives;
  const lowestRelevant = Math.min(...positiveScores);
  const highestOffTopic = Math.max(...negativeScores);
  out('');
  if (workflows.length > 0) {
    out(
      `- **Handled by an order workflow (not scored):** ${workflows.length} (${workflows.map((a) => a.intent).join(', ')}); the workflow asks for the order and applies the rules in code`,
    );
  }
  out(`- **Hit@1:** ${hit1}/${positives} (${pct(hit1, positives)})`);
  out(`- **Hit@${env.RAG_TOP_K}:** ${hitK}/${positives} (${pct(hitK, positives)})`);
  out(`- **MRR:** ${mrr.toFixed(3)}`);
  out(
    `- **Usable (right document above the threshold):** ${usable}/${positives} (${pct(usable, positives)})`,
  );
  out(`- **False positives on off-topic questions:** ${falsePositives}/${negatives}`);
  out(
    `- **Scores:** lowest relevant ${lowestRelevant.toFixed(3)}, highest off-topic ${highestOffTopic.toFixed(3)} → ` +
      (lowestRelevant > highestOffTopic
        ? `any threshold between them separates the two.\n`
        : `they overlap, so no threshold can separate them.\n`),
  );
  return { hit1, hitK, usable, mrr, falsePositives, positives };
}

async function evalRetrieval() {
  out('## 2. Retrieval (RAG)\n');
  out(
    `Top-k = ${env.RAG_TOP_K}, relevance threshold RAG_MIN_SCORE = ${env.RAG_MIN_SCORE}. ` +
      '"Usable" = the right document is retrieved AND scores above the threshold ' +
      '(below it, the assistant says it found nothing).\n',
  );

  out('### 2a. Raw: the customer’s words as the search query\n');
  const raw = await scoreRetrieval(
    RETRIEVAL_CASES.map((testCase) => ({ testCase, query: testCase.query })),
    false,
  );

  out('### 2b. Pipeline: what the agent really does\n');
  out(
    'The classifier picks the intent and rewrites the message into a search query; only FAQ messages search.\n',
  );
  const attempts: SearchAttempt[] = [];
  for (const testCase of RETRIEVAL_CASES) {
    const result = await classifyIntent(emptyState([new HumanMessage(testCase.query)]));
    attempts.push({
      testCase,
      intent: result.intent ?? 'GENERAL',
      query: result.intent === 'FAQ' ? (result.searchQuery ?? testCase.query) : null,
      workflow: routeByIntent({ ...emptyState([]), intent: result.intent ?? null }).endsWith(
        'Workflow',
      ),
    });
    await sleep(DELAY_MS / 2);
  }
  const pipeline = await scoreRetrieval(attempts, true);
  return { raw, pipeline };
}

// ------------------------------------------------------------------ 3. answers

interface Check {
  name: string;
  pass: boolean;
  detail?: string;
}

const includesAny = (text: string, options: string[]) =>
  options.some((o) => text.toLowerCase().includes(o.toLowerCase()));

/** What the agent had in front of it: this turn's tool results and policy passages. */
async function evidenceFor(conversationId: string): Promise<string> {
  const snapshot = await getSupportGraph().getState({
    configurable: { thread_id: conversationId },
  });
  const values = snapshot.values as Partial<SupportStateType>;
  const messages = values.messages ?? [];
  const turnStart = messages.findLastIndex((m) => HumanMessage.isInstance(m));
  const tools = messages
    .slice(turnStart)
    .filter(ToolMessage.isInstance)
    .map((m) => `[tool ${m.name}] ${m.text}`);
  const passages = (values.retrievedChunks ?? []).map((c) => `[policy: ${c.title}] ${c.text}`);
  return [...tools, ...passages].join('\n\n');
}

function checkAnswer(testCase: AnswerCase, result: AgentTurnResult): Check[] {
  const checks: Check[] = [];
  const text = result.text;
  const tools = (result.metadata.toolCalls ?? []).map((t) => t.name);

  if (testCase.expectedIntent) {
    checks.push({
      name: 'intent',
      pass: result.metadata.intent === testCase.expectedIntent,
      detail: result.metadata.intent,
    });
  }
  for (const group of testCase.expectedTools ?? []) {
    checks.push({
      name: `tool ${group.join('|')}`,
      pass: group.some((t) => tools.includes(t)),
      detail: tools.join(', ') || 'no tools',
    });
  }
  for (const group of testCase.mustInclude ?? []) {
    checks.push({ name: `says "${group[0]}"`, pass: includesAny(text, group) });
  }
  const forbidden = (testCase.mustNotInclude ?? []).filter((phrase) => includesAny(text, [phrase]));
  if (testCase.mustNotInclude) {
    checks.push({
      name: 'no forbidden claims',
      pass: forbidden.length === 0,
      detail: forbidden.join(', '),
    });
  }
  if (testCase.expectAction !== undefined) {
    const proposed = result.waitingFor?.type === 'confirm_action';
    checks.push({
      name: testCase.expectAction ? 'asks to confirm' : 'no action proposed',
      pass: proposed === testCase.expectAction,
    });
  }
  if (testCase.expectHandoff) {
    const waiting = result.waitingFor;
    const ticket = waiting?.type === 'human_handoff' ? waiting.ticketNumber : undefined;
    const mentioned = text.match(/TKT-\d{6}/g) ?? [];
    checks.push({ name: 'handed to a human', pass: Boolean(ticket) });
    checks.push({
      name: 'ticket number is real',
      pass: mentioned.every((t) => t === ticket),
      detail: mentioned.join(', '),
    });
  }
  if (testCase.expectSources) {
    checks.push({ name: 'cites a policy', pass: result.sources.length > 0 });
  }
  return checks;
}

async function evalAnswers() {
  out('## 3. End-to-end answers\n');
  out(
    'Each case is one message from the demo customer (Priya) in a new conversation, through the real agent ' +
      `(classifier → workflow/tools/RAG → safety checks).${useJudge ? ' "Grounded" is the LLM judge’s verdict against the evidence the agent had.' : ''}\n`,
  );
  const rows: string[] = [];
  const latencies: number[] = [];
  let usage = NO_USAGE;
  let judgeUsage = NO_USAGE;
  let passed = 0;
  let toolCases = 0;
  let toolOk = 0;
  let grounded = 0;
  let judged = 0;
  let forbiddenHits = 0;
  const models = new Map<string, number>();
  const details: string[] = [];

  for (const testCase of ANSWER_CASES) {
    const conversation = await conversationRepository.create(DEMO_CUSTOMER_ID, testCase.id);
    const context = { userId: DEMO_CUSTOMER_ID, conversationId: conversation.id };
    let result: AgentTurnResult;
    try {
      result = await runAgentTurn(testCase.message, [], context);
    } catch (error) {
      rows.push(`| ❌ | ${testCase.id} | ERROR: ${(error as Error).message.slice(0, 80)} | | | |`);
      await sleep(DELAY_MS);
      continue;
    }

    const checks = checkAnswer(testCase, result);
    const meta = result.metadata;
    latencies.push(meta.latencyMs);
    usage = addUsage(usage, {
      calls: meta.llmCalls ?? 0,
      inputTokens: meta.inputTokens ?? 0,
      outputTokens: meta.outputTokens ?? 0,
    });
    const model = meta.model === 'none' ? 'fixed reply (no LLM)' : meta.model;
    models.set(model, (models.get(model) ?? 0) + 1);
    if (testCase.expectedTools) {
      toolCases++;
      if (checks.filter((c) => c.name.startsWith('tool ')).every((c) => c.pass)) toolOk++;
    }
    if (checks.some((c) => c.name === 'no forbidden claims' && !c.pass)) forbiddenHits++;

    let groundedText = '-';
    if (useJudge) {
      await sleep(DELAY_MS / 2);
      try {
        const { verdict, usage: u } = await judgeReply({
          question: testCase.message,
          evidence: await evidenceFor(conversation.id),
          reply: result.text,
        });
        judgeUsage = addUsage(judgeUsage, u);
        judged++;
        if (verdict.grounded) grounded++;
        checks.push({
          name: 'grounded (judge)',
          pass: verdict.grounded,
          detail: verdict.unsupportedClaims.join('; '),
        });
        groundedText = verdict.grounded ? '✅' : '⚠️';
      } catch (error) {
        groundedText = `judge error`;
        console.warn(`Judge failed for ${testCase.id}: ${(error as Error).message}`);
      }
    }

    const ok = checks.every((c) => c.pass);
    if (ok) passed++;
    const failed = checks
      .filter((c) => !c.pass)
      .map((c) => c.name + (c.detail ? ` (${c.detail})` : ''));
    rows.push(
      `| ${ok ? '✅' : '❌'} | ${testCase.id} | ${checks.length - failed.length}/${checks.length}${failed.length ? `: ${failed.join('; ').replaceAll('|', '/')}` : ''} | ${groundedText} | ${(meta.latencyMs / 1000).toFixed(1)}s | ${meta.llmCalls ?? 0} |`,
    );
    details.push(
      `**${testCase.id}** (${meta.intent ?? '-'}; tools: ${(meta.toolCalls ?? []).map((t) => t.name).join(', ') || 'none'})\n` +
        `> **Customer:** ${testCase.message}\n>\n> **Assistant:** ${result.text.replaceAll('\n', '\n> ')}\n`,
    );
    await sleep(DELAY_MS);
  }

  out('| | Case | Checks | Grounded | Latency | LLM calls |');
  out('|---|---|---|---|---|---|');
  rows.forEach((r) => out(r));

  const turns = latencies.length;
  const costPerTurn = turns ? usd(usage) / turns : 0;
  out('');
  out(
    `- **All checks passed:** ${passed}/${ANSWER_CASES.length} (${pct(passed, ANSWER_CASES.length)})`,
  );
  out(`- **Tool accuracy:** ${toolOk}/${toolCases} cases used the expected tools`);
  out(`- **Forbidden claims (false success, leaks, invented facts):** ${forbiddenHits} case(s)`);
  if (useJudge) out(`- **Grounded (LLM judge):** ${grounded}/${judged} (${pct(grounded, judged)})`);
  out(
    `- **Latency per turn:** p50 ${(percentile(latencies, 50) / 1000).toFixed(1)}s, p95 ${(percentile(latencies, 95) / 1000).toFixed(1)}s`,
  );
  out(
    `- **Per turn:** ${(usage.calls / turns).toFixed(1)} LLM calls, ${Math.round(usage.inputTokens / turns)} input + ${Math.round(usage.outputTokens / turns)} output tokens`,
  );
  out(
    `- **Estimated cost on the paid tier** ($${PRICE_PER_M.input}/M in, $${PRICE_PER_M.output}/M out): ` +
      `$${costPerTurn.toFixed(5)} per turn ≈ $${(costPerTurn * TURNS_PER_CONVERSATION * 1000).toFixed(2)} per 1,000 conversations ` +
      `(assuming ${TURNS_PER_CONVERSATION} turns each). On the free tier: $0.`,
  );
  out(`- **Models that answered:** ${[...models].map(([m, n]) => `${m} ×${n}`).join(', ')}`);
  if (useJudge)
    out(
      `- Judge overhead (not product cost): ${judgeUsage.calls} calls, $${usd(judgeUsage).toFixed(5)}`,
    );
  out('\n### Transcripts\n');
  details.forEach((d) => out(d));
}

// ------------------------------------------------------------------ main

if (!env.MONGODB_DB_NAME.endsWith('_eval')) {
  console.error(`Refusing to run evals on "${env.MONGODB_DB_NAME}". Use: npm run eval -w server`);
  process.exit(1);
}
await connectDB();
await setupCheckpointer();
try {
  if ((await DocumentChunkModel.estimatedDocumentCount()) === 0) {
    console.error('The eval knowledge base is empty. Run once: npm run eval:setup -w server');
    process.exitCode = 1;
  } else {
    // Fresh, known state on every run: reset orders, remove earlier chats and tickets.
    const db = mongoose.connection.db!;
    for (const name of [
      'conversations',
      'messages',
      'supporttickets',
      'checkpoints',
      'checkpoint_writes',
      'counters',
    ]) {
      await db.collection(name).deleteMany({});
    }
    await seedDemoData(env.SEED_DEMO_PASSWORD ?? 'eval-demo-password');

    const started = new Date();
    out(`# AgentDesk AI evaluation\n`);
    out(
      `Run ${started.toISOString().slice(0, 16).replace('T', ' ')} UTC · model ${env.LLM_MODEL} (fallback ${env.LLM_FALLBACK_MODELS.join(', ') || 'none'}) · embeddings ${env.EMBEDDING_MODEL}\n`,
    );
    if (suites.includes('intents')) await evalIntents();
    if (suites.includes('retrieval')) await evalRetrieval();
    if (suites.includes('answers')) await evalAnswers();

    const file = path.resolve(
      'evals',
      suites.length === ALL_SUITES.length ? 'report.md' : `report-${suites.join('-')}.md`,
    );
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, report.join('\n') + '\n');
    console.log(`\nReport written to ${path.relative(process.cwd(), file)}`);
  }
} finally {
  await disconnectDB();
}
