-- Public media lookup without a tenant context. Returns only files marked public.
CREATE OR REPLACE FUNCTION public_file(p_id uuid)
RETURNS TABLE (storage_key text, mime text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT f.storage_key, f.mime FROM files f WHERE f.id = p_id AND f.visibility = 'public'
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public_file(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public_file(uuid) TO regulars_app;
