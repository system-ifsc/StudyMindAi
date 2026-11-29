import { institutionalLinks, fetchAcademicDocument } from "./academic-document.server";
import {
  academicCourseName,
  isOfficialAcademicUrl,
  type AcademicIdentity,
} from "@/lib/core/academic";
import {
  academicDiscoveryScore,
  institutionalAcronyms,
  institutionalSearchForms,
} from "@/lib/core/academic-discovery";
const extra = () => (process.env["PPC_OFFICIAL_DOMAINS"] ?? "").split(",").filter(Boolean);
/** Free public search: no account, API key, or paid service is enabled. Every result is revalidated before reading. */
export async function freeAcademicSearch(
  identity: {
    [K in keyof AcademicIdentity]?: AcademicIdentity[K] | undefined;
  },
  trace: (event: unknown) => void = () => {},
) {
  const deadline = Date.now() + 90000;
  const query = [
    identity.institution,
    identity.campus,
    identity.course,
    identity.modality,
    "projeto pedagógico PPC",
  ]
    .filter(Boolean)
    .join(" ");
  const urls: string[] = [];
  // Public Wikidata metadata resolves names and aliases to declared institutional websites.
  // It is only a discovery hint: HTTPS/domain/DNS/document identity checks still apply.
  try {
    const response = await fetch(
      "https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=pt&limit=3&search=" +
        encodeURIComponent(identity.institution ?? ""),
      {
        redirect: "error",
        signal: AbortSignal.timeout(7000),
        headers: { "User-Agent": "StudyMindAcademicDiscovery/1.0 (public academic documents)" },
      },
    );
    const data = response.ok ? await response.json() : {};
    const ids = (data.search ?? [])
      .map((r: { id?: string }) => r.id)
      .filter((id: string) => /^Q\d+$/.test(id))
      .slice(0, 3);
    if (ids.length) {
      const entities = await fetch(
        "https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims&ids=" +
          ids.join("|"),
        { redirect: "error", signal: AbortSignal.timeout(7000) },
      );
      const payload = entities.ok ? await entities.json() : {};
      for (const entity of Object.values(payload.entities ?? {}) as {
        claims?: { P856?: { mainsnak?: { datavalue?: { value?: string } } }[] };
      }[])
        for (const claim of entity.claims?.P856 ?? []) {
          const value = claim.mainsnak?.datavalue?.value;
          if (typeof value === "string") {
            const url = value.replace(/^http:/, "https:");
            if (isOfficialAcademicUrl(url, extra())) urls.push(url);
          }
        }
    }
  } catch (error) {
    trace({ provider: "wikidata", error: (error as Error).message });
  }
  for (const acronym of institutionalAcronyms(identity.institution ?? ""))
    for (const suffix of ["edu.br", "br"]) {
      const url = `https://${acronym}.${suffix}/`;
      if (isOfficialAcademicUrl(url, extra())) {
        const campus = (identity.campus ?? "")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .replace(/^campus /, "")
          .replace(/[^a-z0-9]+/g, "-");
        if (campus) urls.push(`${url}${campus}/`, `${url}web/campus-${campus}`);
        urls.push(url);
      }
    }

  const courseQuery = academicCourseName(identity.course ?? "");
  const parentDomain = (host: string) =>
    host
      .split(".")
      .slice(/\.(edu|gov)\.br$/.test(host) ? -3 : -2)
      .join(".");
  const institutionDomains = new Set(urls.map((url) => parentDomain(new URL(url).hostname)));
  const scope = urls[0]
    ? `site:${new URL(urls[0]).hostname.replace(/^www\./, "")}`
    : identity.institution;
  // At most two independent read-only requests; do not spend two timeout windows
  // before trying the institution's own catalog when external search is unavailable.
  const queries = [
    ...new Set(
      [
        `${scope} "${courseQuery}" "${identity.campus ?? ""}" PPC`,
        `${identity.institution ?? ""} "${courseQuery}" projeto pedagógico filetype:pdf`,
      ].map((q) => (identity.course ? q : query)),
    ),
  ];
  await Promise.all(
    queries.map(async (q) => {
      try {
        const response = await fetch(
          "https://www.bing.com/search?format=rss&q=" + encodeURIComponent(q),
          { redirect: "error", signal: AbortSignal.timeout(15000) },
        );
        if (!response.ok) return;
        const xml = await response.text();
        if (xml.length > 1_000_000) throw new Error("Resposta de pesquisa excessiva.");
        for (const item of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
          const url = item[1]?.match(/<link>([\s\S]*?)<\/link>/)?.[1]?.replace(/&amp;/g, "&");
          if (
            url &&
            isOfficialAcademicUrl(url, extra()) &&
            (!institutionDomains.size ||
              institutionDomains.has(parentDomain(new URL(url).hostname))) &&
            !urls.includes(url)
          )
            urls.push(url);
        }
      } catch (error) {
        trace({ provider: "bing-rss", error: (error as Error).message });
      }
    }),
  );
  const candidates: { url: string; title: string }[] = [];
  const visited = new Set<string>();
  const protectedHosts = new Set<string>();
  const searchedPlone = new Set<string>();
  const relevance = (value: string) => academicDiscoveryScore(value, identity);
  const courseMatches = (value: string) => {
    let decoded = value;
    try {
      decoded = decodeURIComponent(value);
    } catch {
      /* invalid encodings do not receive a relevance boost */
    }
    const normalized = decoded
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    const tokens = (identity.course ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .split(/\W+/)
      .filter(
        (w) =>
          w.length > 3 &&
          !["curso", "tecnico", "bacharelado", "engenharia", "ciencia", "ciencias"].includes(w),
      );
    return tokens.length > 0 && tokens.every((w) => normalized.includes(w));
  };
  // Institutional CMS search and sitemaps are independent of external search engines.
  // Fixed public endpoints only; do not solve CAPTCHAs or follow access-control redirects.
  const queue = urls.map((url) => ({ url, depth: 0, score: relevance(url) }));
  // Common public university multisite layouts. These are bounded discovery
  // hypotheses, never proof of a course: document identity is checked later.
  const courseSite = courseQuery
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^(engenharia|ciencias?|bacharelado|licenciatura|tecnologia)\s+(de|da|em)\s+/, "")
    .replace(/[^a-z0-9]+/g, "-");
  if (/^[a-z][a-z0-9-]{2,60}$/.test(courseSite))
    for (const domain of [...institutionDomains].slice(0, 2))
      for (const host of [`${courseSite}.paginas.${domain}`, `${courseSite}.${domain}`]) {
        const url = `https://${host}/`;
        if (isOfficialAcademicUrl(url, extra())) queue.push({ url, depth: 0, score: 45 });
      }
  const roots = [
    ...new Set(
      urls.filter(
        (url) =>
          !new URL(url).search && new URL(url).pathname.split("/").filter(Boolean).length <= 1,
      ),
    ),
  ]
    .filter(
      (url, index, all) =>
        all.findIndex((other) => other.replace("//www.", "//") === url.replace("//www.", "//")) ===
        index,
    )
    .slice(0, 2);
  for (const root of roots) {
    if (!identity.course) break;
    const base = root.endsWith("/") ? root : root + "/";
    const term = identity.course.replace(/^(Curso )?T[eé]cnico em /i, "");
    queue.push({ url: base + "?s=" + encodeURIComponent(term), depth: 0, score: 12 });
    queue.push({ url: base + "wp-sitemap.xml", depth: 0, score: 10 });
    queue.push({
      url: base + "wp-json/wp/v2/search?per_page=8&subtype=page&search=" + encodeURIComponent(term),
      depth: 0,
      score: 12,
    });
  }
  queue.sort((a, b) => b.score - a.score);
  let processed = 0;
  for (let index = 0; index < queue.length && processed < 40 && Date.now() < deadline; index++) {
    const { url, depth } = queue[index]!;
    const canonical = new URL(url);
    canonical.hostname = canonical.hostname.replace(/^www\./, "");
    if (visited.has(canonical.href) || protectedHosts.has(canonical.hostname)) continue;
    visited.add(canonical.href);
    processed++;
    try {
      const resource = await fetchAcademicDocument(url);
      if (resource.bytes.subarray(0, 5).toString() === "%PDF-") {
        if (/ppc|projeto.{0,30}pedag|matriz|curricul/i.test(url) && relevance(url) > 4)
          candidates.push({ url: resource.url, title: "PPC institucional localizado" });
        continue;
      }
      const html = resource.bytes.toString("utf8");
      const finalUrl = new URL(resource.url);
      finalUrl.hostname = finalUrl.hostname.replace(/^www\./, "");
      visited.add(finalUrl.href);
      if (resource.contentType.includes("json")) {
        const payload = JSON.parse(html);
        const rows = Array.isArray(payload) ? payload : payload.items;
        if (Array.isArray(rows))
          for (const row of rows.slice(0, 12)) {
            const url = row.url ?? row["@id"];
            if (
              typeof url === "string" &&
              isOfficialAcademicUrl(url, extra()) &&
              parentDomain(new URL(url).hostname) === parentDomain(new URL(resource.url).hostname)
            )
              queue.splice(index + 1, 0, {
                url,
                depth: depth + 1,
                score: relevance(url + " " + String(row.title ?? "")) + 10,
              });
          }
        const pending = queue.splice(index + 1);
        pending.sort((a, b) => b.score - a.score || a.depth - b.depth);
        queue.push(...pending);
        continue;
      }
      if (resource.contentType.includes("xml")) {
        const locations = [...html.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/g)].map((m) =>
          m[1]!.replace(/&amp;/g, "&"),
        );
        for (const link of locations
          .filter(
            (l) =>
              isOfficialAcademicUrl(l, extra()) && (/sitemap.*page/i.test(l) || courseMatches(l)),
          )
          .slice(0, 8))
          queue.splice(index + 1, 0, { url: link, depth: depth + 1, score: relevance(link) + 5 });
        continue;
      }
      trace({
        url: resource.url,
        size: html.length,
        wp: html.includes("wp-json"),
        type: resource.contentType,
      });
      if (html.length > 1500000) continue;
      const origin = new URL(resource.url).origin;
      if (
        /name=["']generator["'][^>]*content=["']Plone|content=["']Plone[^>]*name=["']generator["']/i.test(
          html,
        ) &&
        courseQuery &&
        !searchedPlone.has(origin)
      ) {
        searchedPlone.add(origin);
        const quote = (text: string) => '"' + text.replace(/["\\]/g, " ").slice(0, 200) + '"';
        const terms = [quote(courseQuery), identity.campus ? quote(identity.campus) : ""]
          .filter(Boolean)
          .join(" AND ");
        const api = new URL("/++api++/@search", origin);
        api.searchParams.set("SearchableText", terms);
        api.searchParams.set("b_size", "8");
        queue.splice(index + 1, 0, { url: api.href, depth: depth + 1, score: 60 });
      }
      if (depth < 2) {
        const searchQuery = [courseQuery, identity.campus].filter(Boolean).join(" ");
        for (const searchUrl of institutionalSearchForms(html, resource.url, searchQuery))
          if (isOfficialAcademicUrl(searchUrl, extra()) && !visited.has(searchUrl))
            queue.splice(index + 1, 0, { url: searchUrl, depth: depth + 1, score: 50 });
      }
      const linkHtml = html.replace(
        /<option\b[^>]*value\s*=\s*["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/option>/gi,
        '<a href="$1">$2</a>',
      );
      const links = [
        ...linkHtml.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi),
      ]
        .flatMap((m) => {
          try {
            const parsedLink = new URL(m[1]!.replace(/&amp;/g, "&"), resource.url);
            if (parsedLink.protocol === "http:") parsedLink.protocol = "https:";
            parsedLink.hash = "";
            const link = parsedLink.href,
              title = m[2]!.replace(/<[^>]*>/g, " ").trim();
            const parent = (host: string) =>
              host
                .split(".")
                .slice(/\.(edu|gov)\.br$/.test(host) ? -3 : -2)
                .join(".");
            return parent(new URL(link).hostname) === parent(new URL(resource.url).hostname) &&
              isOfficialAcademicUrl(link, extra())
              ? [{ url: link, title }]
              : [];
          } catch {
            return [];
          }
        })
        .sort((a, b) => relevance(b.url + " " + b.title) - relevance(a.url + " " + a.title));
      const docs = institutionalLinks(html, resource.url).filter(
        (l) =>
          relevance(l.url + " " + l.title) > 5 &&
          (!identity.course ||
            courseMatches(new URL(l.url).pathname + " " + l.title) ||
            courseMatches(new URL(resource.url).pathname) ||
            courseMatches(
              [...html.matchAll(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/gi)]
                .map((m) => m[1]!.replace(/<[^>]*>/g, " "))
                .join(" "),
            )),
      );
      if (docs.length) candidates.push(...docs);
      // WordPress exposes a free institutional search endpoint, including subdirectory campuses.
      if (html.includes("wp-json") && identity.course && depth < 2) {
        const declaredApi = html.match(/href=["'](https?:\/\/[^"']+\/wp-json\/)["']/i)?.[1];
        const root = declaredApi
          ? declaredApi.replace(/wp-json\/$/, "")
          : new URL(resource.url).origin + "/";
        try {
          const result = await fetchAcademicDocument(
            root +
              "wp-json/wp/v2/search?per_page=8&subtype=page&search=" +
              encodeURIComponent(identity.course.replace(/^(Curso )?T[eé]cnico em /i, "")),
          );
          const rows = JSON.parse(result.bytes.toString("utf8"));
          trace({ wordpress: root, results: Array.isArray(rows) ? rows.length : 0 });
          if (Array.isArray(rows))
            for (const row of rows)
              if (typeof row.url === "string" && isOfficialAcademicUrl(row.url, extra()))
                queue.splice(index + 1, 0, {
                  url: row.url,
                  depth: depth + 1,
                  score: relevance(row.url + " " + String(row.title ?? "")),
                });
        } catch (error) {
          trace({ wordpress: root, error: (error as Error).message });
          /* Portal may not use WordPress. */
        }
      }
      if (depth < 6)
        queue.splice(
          index + 1,
          0,
          ...links
            .filter(
              (l) =>
                relevance(l.url + " " + l.title) > 0 &&
                !visited.has(l.url) &&
                !(
                  new URL(l.url).pathname.endsWith("/search") &&
                  new URL(l.url).searchParams.has("category")
                ),
            )
            .slice(0, 8)
            .map((l) => ({
              url: l.url,
              depth: depth + 1,
              score: relevance(l.url + " " + l.title),
            })),
        );
    } catch (error) {
      trace({ url, error: (error as Error).message });
      if ((error as Error).message.includes("exige validação externa")) {
        protectedHosts.add(canonical.hostname);
        trace({ protectionRespected: true, host: canonical.hostname });
      }
      /* The next public source can still succeed. */
    }
    const tail = queue.splice(index + 1);
    tail.sort((a, b) => b.score - a.score || a.depth - b.depth);
    queue.push(...tail);
    if (candidates.length && processed > 6) break;
  }

  return [...new Map(candidates.map((c) => [c.url, c])).values()]
    .sort((a, b) => relevance(b.url + " " + b.title) - relevance(a.url + " " + a.title))
    .slice(0, 8);
}
