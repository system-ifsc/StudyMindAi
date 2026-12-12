ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url text;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_avatar_data CHECK (
  avatar_url IS NULL OR (
    length(avatar_url) <= 90000 AND avatar_url ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'
  )
);

CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE photo text := NEW.raw_user_meta_data->>'avatar_url';
BEGIN
  IF photo IS NOT NULL AND (length(photo) > 90000 OR photo !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$') THEN
    photo := NULL;
  END IF;
  INSERT INTO public.profiles (id, display_name, avatar_url)
  VALUES (NEW.id, left(coalesce(NEW.raw_user_meta_data->>'name', NEW.raw_user_meta_data->>'full_name', split_part(NEW.email,'@',1), ''), 80), photo)
  ON CONFLICT (id) DO NOTHING;
  -- Keep image bytes out of user metadata included in session tokens.
  IF NEW.raw_user_meta_data->>'avatar_url' LIKE 'data:%' THEN
    UPDATE auth.users SET raw_user_meta_data = raw_user_meta_data - 'avatar_url' WHERE id = NEW.id;
  END IF;
  RETURN NEW;
END $$;
