import Replicate from 'replicate';

const replicate = new Replicate({ auth: process.env.REPLICATE_API_TOKEN });

// Vulnerable media endpoint: high-cost Replicate run without rate-limit or quota check (COST-004)
export async function POST(req: Request) {
  const { prompt } = await req.json();
  const output = await replicate.run('black-forest-labs/flux-pro', { input: { prompt } });
  return Response.json({ output });
}
