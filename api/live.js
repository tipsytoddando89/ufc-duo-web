// Live results + fight stats for UFC 335, pulled from ESPN's public feeds.
// Cached at Vercel's edge for 15s so every viewer shares the same fetch.
const EVENT = "600061401";
const DATE = "20261212";
const SB = `https://site.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard?dates=${DATE}`;
const STATS = (c, a) => `https://sports.core.api.espn.com/v2/sports/mma/leagues/ufc/events/${EVENT}/competitions/${c}/competitors/${a}/statistics`;

const get = async (u) => {
  const r = await fetch(u, { headers: { "user-agent": "Mozilla/5.0 UFC-Duo" } });
  if (!r.ok) throw new Error(`${r.status} ${u}`);
  return r.json();
};

function method(details = []) {
  const d = details
    .filter((x) => /Unofficial Winner/i.test(x?.type?.text || ""))
    .sort((a, b) => Number(b.id) - Number(a.id))[0];
  if (!d) return null;
  const t = d.type.text.replace(/Unofficial Winner\s*/i, "");
  if (/kotko|ko|tko/i.test(t)) return "KO/TKO";
  if (/sub/i.test(t)) return "Submission";
  if (/dec/i.test(t)) return "Decision";
  return t;
}

function pickStats(json) {
  const s = {};
  for (const cat of json?.splits?.categories || []) for (const x of cat.stats || []) s[x.name] = x.value || 0;
  const zone = (z) => ({
    l: (s[`sigDistance${z}StrikesLanded`] || 0) + (s[`sigClinch${z}StrikesLanded`] || 0) + (s[`sigGround${z}StrikesLanded`] || 0),
    a: (s[`sigDistance${z}StrikesAttempted`] || 0) + (s[`sigClinch${z}StrikesAttempted`] || 0) + (s[`sigGround${z}StrikesAttempted`] || 0)
  });
  return {
    kd: s.knockDowns || 0,
    tot: { l: s.totalStrikesLanded || 0, a: s.totalStrikesAttempted || 0 },
    sig: { l: s.sigStrikesLanded || 0, a: s.sigStrikesAttempted || 0 },
    head: zone("Head"), body: zone("Body"), legs: zone("Leg"),
    ctrl: s.timeInControl || 0,
    td: { l: s.takedownsLanded || 0, a: s.takedownsAttempted || 0 },
    sub: s.submissions || 0
  };
}

export default async function handler(req, res) {
  try {
    const sb = await get(SB);
    const ev = (sb.events || []).find((e) => e.id === EVENT);
    if (!ev) throw new Error("event not found");
    const fights = await Promise.all((ev.competitions || []).map(async (c) => {
      const st = c.status || {}, ty = st.type || {};
      const started = ty.state === "post" || (ty.state === "in" && (st.period || 0) > 0);
      const fighters = await Promise.all((c.competitors || []).map(async (k) => {
        let stats = null;
        if (started) { try { stats = pickStats(await get(STATS(c.id, k.id))); } catch (e) { stats = null; } }
        return {
          id: k.id,
          name: k.athlete?.displayName || "",
          winner: !!k.winner,
          record: (k.records || []).find((r) => r.name === "overall")?.summary || null,
          scores: (k.linescores?.[0]?.linescores || []).map((x) => x.value),
          stats
        };
      }));
      return {
        id: c.id,
        state: ty.state,                 // pre | in | post
        status: ty.name,                 // STATUS_SCHEDULED, STATUS_PRE_FIGHT, STATUS_IN_PROGRESS, STATUS_FINAL ...
        detail: ty.shortDetail || ty.detail || "",
        final: !!ty.completed,
        round: st.period || 0,
        clock: st.displayClock || "",
        rounds: c.format?.regulation?.periods || 3,
        method: ty.completed ? method(c.details) : null,
        fighters
      };
    }));
    res.setHeader("cache-control", "public, s-maxage=15, stale-while-revalidate=30");
    res.setHeader("access-control-allow-origin", "*");
    res.status(200).json({ updated: new Date().toISOString(), event: ev.name, fights });
  } catch (e) {
    res.setHeader("cache-control", "no-store");
    res.status(502).json({ error: String(e.message || e) });
  }
}
