-- Vulnerable Supabase migration:
-- SUPA-001: invoices table created without ENABLE ROW LEVEL SECURITY
CREATE TABLE public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  amount_cents integer NOT NULL
);

-- SUPA-002 + SUPA-003 + SUPA-004: overly permissive policies
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY,
  email text NOT NULL
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "public read all profiles" ON public.profiles
  FOR SELECT USING (true);

CREATE POLICY "any auth user updates any profile" ON public.profiles
  FOR UPDATE USING (auth.role() = 'authenticated');

CREATE POLICY "insert profile without check" ON public.profiles
  FOR INSERT TO authenticated;

-- SUPA-007: public storage write without auth.uid()
CREATE POLICY "anyone upload avatars" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'avatars');

-- SUPA-008: SECURITY DEFINER without search_path
CREATE OR REPLACE FUNCTION public.promote_user(uid uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
AS $$
  UPDATE public.profiles SET email = 'admin@example.com' WHERE id = uid;
$$;
