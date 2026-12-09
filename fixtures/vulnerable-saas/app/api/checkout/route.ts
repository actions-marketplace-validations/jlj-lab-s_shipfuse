// PAY-004: accepts price/amount/isPro directly from client req.body
export async function POST(req: Request) {
  const { price, amount, isPro, userId } = await req.json();
  return Response.json({ ok: true, charged: amount ?? price, isPro, userId });
}
