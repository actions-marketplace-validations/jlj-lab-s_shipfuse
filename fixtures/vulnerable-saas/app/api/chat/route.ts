import OpenAI from 'openai';

const openai = new OpenAI({
  apiKey: 'sk-proj-FixtureOpenAI0001'
});

// Vulnerable AI endpoint: no rate limit (COST-001), no auth (COST-002), no max_tokens (COST-003), flagship gpt-4o unauthenticated (COST-008)
export async function POST(req: Request) {
  const { prompt } = await req.json();
  const completion = await openai.chat.completions.create({
    model: 'gpt-4o',
    messages: [{ role: 'user', content: prompt }]
  });
  return Response.json({ reply: completion.choices[0]?.message?.content ?? '' });
}
