// AI ticket triage.
//
// If ANTHROPIC_API_KEY is set in the backend .env, this calls the real
// Claude API to get a structured suggestion. The key is only ever read
// on the server (process.env) and is never sent to the frontend.
//
// If the key is missing, or the API call fails or times out for any
// reason, we fall back to a deterministic rule-based triage so the
// ticket can still always be created and handled manually.

const CATEGORY_RULES = [
  { category: 'Billing', keywords: ['charge', 'charged', 'refund', 'payment', 'invoice', 'billed', 'money', 'price', 'subscription'] },
  { category: 'Technical', keywords: ['bug', 'error', 'crash', 'not working', 'broken', 'login', 'password', 'app', 'website', 'load'] },
  { category: 'Delivery', keywords: ['delivery', 'shipping', 'late', 'delayed', 'package', 'order', 'arrive', 'tracking'] },
  { category: 'Account', keywords: ['account', 'profile', 'email', 'access', 'locked', 'verify', 'signup', 'register'] },
  { category: 'Service Quality', keywords: ['rude', 'worker', 'poor', 'unhappy', 'quality', 'complain', 'complaint', 'bad service'] },
];

const HIGH_PRIORITY_WORDS = ['urgent', 'asap', 'immediately', 'twice', 'fraud', 'unauthorized', 'emergency', 'not working', 'down', 'angry', 'legal'];
const LOW_PRIORITY_WORDS = ['question', 'wondering', 'minor', 'whenever', 'suggestion', 'feedback'];

function heuristicTriage(subject, description) {
  const text = `${subject} ${description}`.toLowerCase();

  let category = 'General';
  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.some((k) => text.includes(k))) {
      category = rule.category;
      break;
    }
  }

  let priority = 'Medium';
  if (HIGH_PRIORITY_WORDS.some((w) => text.includes(w))) priority = 'High';
  else if (LOW_PRIORITY_WORDS.some((w) => text.includes(w))) priority = 'Low';

  const summary =
    description.length > 140 ? description.slice(0, 137).trim() + '...' : description;

  return { category, priority, summary, source: 'rule-based (fallback)' };
}

async function callAnthropic(subject, description) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('No ANTHROPIC_API_KEY configured');

  const prompt = `You triage customer support tickets. Given the subject and description below, respond with ONLY a JSON object (no markdown, no prose) with exactly these keys:
{"category": "<one short category like Billing, Technical, Delivery, Account, Service Quality, or General>", "priority": "<Low, Medium, or High>", "summary": "<one short sentence summarizing the issue>"}

Subject: ${subject}
Description: ${description}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 300,
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: controller.signal,
    });

    if (!resp.ok) throw new Error(`Anthropic API error: ${resp.status}`);
    const data = await resp.json();
    const textBlock = (data.content || []).find((b) => b.type === 'text');
    if (!textBlock) throw new Error('No text in AI response');

    const cleaned = textBlock.text.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(cleaned);

    if (!parsed.category || !parsed.priority || !parsed.summary) {
      throw new Error('AI response missing required fields');
    }
    if (!['Low', 'Medium', 'High'].includes(parsed.priority)) {
      parsed.priority = 'Medium';
    }
    return { ...parsed, source: 'ai' };
  } finally {
    clearTimeout(timeout);
  }
}

async function triage(subject, description) {
  try {
    return await callAnthropic(subject, description);
  } catch (err) {
    // AI unavailable/failed/timed out -> always fall back so ticket
    // creation never blocks on the AI service (per business rules).
    return heuristicTriage(subject, description);
  }
}

module.exports = { triage, heuristicTriage };
