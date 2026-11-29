import { normalizeAcademic, type AcademicIdentity } from "./academic";

/** Only these education tracks receive the default discovery preference. */
export function academicEducationPriority(value: string): number {
  const s = normalizeAcademic(value);
  if (
    /\b(superior|graduacao|bacharelado|licenciatura|tecnologo|tecnologia|pos graduacao)\b/.test(s)
  )
    return 0;
  if (/\btecnic[oa]s?\b/.test(s))
    return /\bconcomitantes?\b/.test(s) && !/\b(integrado|subsequente)\b/.test(s) ? 20 : 0;
  return /\bensino (medio|fundamental)\b/.test(s) ? 20 : 0;
}

export function institutionalAcronyms(value: string): string[] {
  const input = value.trim();
  if (/^[a-z]{2,12}$/i.test(input)) return [input.toLowerCase()];
  return [
    ...new Set([...input.matchAll(/\(([A-Z][A-Z0-9]{1,11})\)/g)].map((m) => m[1]!.toLowerCase())),
  ];
}

/** Ranking hints only; the server still verifies the actual course and campus. */
export function academicDiscoveryScore(
  value: string,
  identity: { [K in keyof AcademicIdentity]?: AcademicIdentity[K] | undefined },
) {
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    /* malformed encodings receive no extra relevance */
  }
  const s = normalizeAcademic(decoded),
    course = normalizeAcademic(identity.course ?? ""),
    campus = normalizeAcademic(identity.campus ?? ""),
    modality = normalizeAcademic(identity.modality ?? "");
  const tokens = course
    .split(" ")
    .filter((w) => w.length > 3 && !["tecnico", "curso", "bacharelado"].includes(w));
  const technical = /\b(tecnico|tec)\b/.test(course),
    higher = /\b(tecnologia|tecnologo|superior|bacharelado|licenciatura)\b/.test(s);
  return (
    academicEducationPriority(s) +
    (campus && s.includes(campus) ? 8 : 0) +
    (campus && s.includes(campus) && /unidade|campus|campi/.test(s) ? 12 : 0) +
    (modality.length > 4 && s.includes(modality) ? 12 : 0) +
    tokens.reduce((n, w) => n + (s.includes(w) ? 10 : 0), 0) +
    (/ppc|projeto.{0,30}pedagog|matriz curr/.test(s) ? 5 : 0) +
    (/curso|campus/.test(s) ? 1 : 0) +
    (technical && higher ? -25 : 0)
  );
}

/** Read-only public search forms; never evaluates scripts, submits POST or includes session tokens. */
export function institutionalSearchForms(html: string, base: string, query: string): string[] {
  const result: string[] = [];
  const attr = (tag: string, name: string) =>
    tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i"))?.[1];
  for (const match of html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)) {
    const attributes = match[1]!,
      body = match[2]!;
    if ((attr(attributes, "method") ?? "get").toLowerCase() !== "get") continue;
    const field = [...body.matchAll(/<input\b[^>]*>/gi)]
      .map((m) => m[0])
      .find(
        (tag) =>
          /^(search|text)$/i.test(attr(tag, "type") ?? "text") &&
          /^(q|s|search|SearchableText|keywords|_\w*keywords)$/i.test(attr(tag, "name") ?? ""),
      );
    if (!field) continue;
    let action = attr(attributes, "action") ?? base;
    // A fixed framework endpoint, not execution of the page's JavaScript.
    if (/Liferay/.test(html) && /search-bar-keywords-input/.test(field)) action = "/search";
    try {
      const url = new URL(action.replace(/&amp;/g, "&"), base);
      if (
        url.origin !== new URL(base).origin ||
        url.username ||
        url.password ||
        url.protocol !== "https:"
      )
        continue;
      url.hash = "";
      url.searchParams.set(attr(field, "name")!, query.slice(0, 400));
      if (url.href.length <= 2000) result.push(url.href);
    } catch {
      /* malformed remote forms are data, never executable instructions */
    }
  }
  return [...new Set(result)].slice(0, 2);
}
