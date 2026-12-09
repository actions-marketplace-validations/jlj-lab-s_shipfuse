import Stripe from 'stripe';

// PAY-007: hardcoded live key
const stripe = new Stripe('sk_live_FixtureKey0001');

// PAY-001 (missing constructEvent), PAY-002 (req.json() before verification), PAY-006 (no idempotency)
export async function POST(req: Request) {
  const event = await req.json();
  if (event.type === 'checkout.session.completed') {
    await upgradeWorkspace(event.data.object.customer);
  }
  return Response.json({ received: true, stripeLoaded: Boolean(stripe) });
}

async function upgradeWorkspace(customerId: string) {
  return customerId;
}
