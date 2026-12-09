import OpenAI from 'openai';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

export const maxDuration = 20;

async function checkRateLimit(userId: string) {
  return { allowed: Boolean(userId) };
}

async function requireUser(req: Request) {
  const token = req.headers.get('Authorization');
  if (!token) return null;
  const { data } = await supabaseServer.auth.getUser(token);
  return data.user;
}

const supabaseServer = {
  auth: {
    getUser: async (_t: string) => ({ data: { user: { id: 'u_1' } } })
  }
};

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const rl = await checkRateLimit(user.id);
  if (!rl.allowed) return Response.json({ error: 'Rate limit exceeded' }, { status: 429 });

  const { prompt } = await req.json();
  const completion = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    max_tokens: 600,
    messages: [{ role: 'user', content: String(prompt).slice(0, 2000) }]
  }, { signal: AbortSignal.timeout(15000) });

  return Response.json({ reply: completion.choices[0]?.message?.content ?? '' });
}
