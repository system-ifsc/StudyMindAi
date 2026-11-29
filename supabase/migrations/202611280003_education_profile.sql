-- Optional for existing accounts; onboarding writes a validated education selection.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS education jsonb;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_education_shape CHECK (
  education IS NULL OR (
    jsonb_typeof(education) = 'object'
    AND education->>'level' IN ('technical', 'secondary', 'primary')
    AND jsonb_typeof(education->'year') = 'number'
    AND (education->>'year')::numeric = trunc((education->>'year')::numeric)
    AND (education->>'year')::numeric BETWEEN 1 AND
      CASE education->>'level' WHEN 'primary' THEN 9 WHEN 'secondary' THEN 3 ELSE 30 END
    AND length(education->>'course_name') BETWEEN 1 AND 150
  ) IS TRUE
);
