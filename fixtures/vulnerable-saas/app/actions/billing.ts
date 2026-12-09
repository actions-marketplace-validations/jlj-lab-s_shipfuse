'use server';

import { createClient } from '@supabase/supabase-js';

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

// APP-001: Server Action mutating DB without auth check
export async function deleteInvoice(invoiceId: string) {
  return db.from('invoices').delete().eq('id', invoiceId);
}
