'use client';

import { useEffect, useState } from 'react';

// SUPA-005: service role key in client component
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;

export function BillingBanner() {
  const [status, setStatus] = useState('free');

  // COST-005: useEffect calling fetch('/api/...') without dependency array
  useEffect(() => {
    fetch('/api/chat', { method: 'POST', body: JSON.stringify({ prompt: 'hi' }) });
    // PAY-005: trusting ?success=true query param on client to grant Pro
    const params = new URLSearchParams(window.location.search);
    if (params.get('success') === 'true') {
      setStatus('pro');
    }
  });

  return status + String(SUPABASE_KEY ?? '');
}
