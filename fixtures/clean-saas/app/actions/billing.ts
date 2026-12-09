'use server';

import { createClient } from '@supabase/supabase-js';

export async function deleteOwnInvoice(invoiceId: string, accessToken: string) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  const { data } = await supabase.auth.getUser(accessToken);
  if (!data.user) throw new Error('Unauthorized');
  return supabase.from('invoices').delete().eq('id', invoiceId).eq('user_id', data.user.id);
}
