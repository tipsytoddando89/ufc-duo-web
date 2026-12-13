// Fighter profile + career averages from ESPN. ?id=<espn athlete id>
const get = async (u) => {
  const r = await fetch(u, { headers: { "user-agent": "Mozilla/5.0 UFC-Duo" } });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
};
export default async function handler(req, res) {
  const id = new URL(req.url, "http://x").searchParams.get("id") || "";
  if (!/^\d{3,10}$/.test(id)) return res.status(400).json({ error: "bad id" });
  try {
    const base = `https://sports.core.api.espn.com/v2/sports/mma/athletes/${id}`;
    const [a, st] = await Promise.all([get(base), get(base + "/statistics").catch(() => null)]);
    const s = {};
    for (const c of st?.splits?.categories || []) for (const x of c.stats || []) s[x.name] = x.value;
    res.setHeader("cache-control", "public, s-maxage=86400, stale-while-revalidate=604800");
    res.status(200).json({
      id, name: a.displayName, nickname: a.nickname || null,
      height: a.displayHeight || null, heightIn: a.height || null,
      weight: a.displayWeight || null,
      reach: a.displayReach || null, reachIn: a.reach || null,
      age: a.age || null, dob: a.dateOfBirth || null,
      country: a.citizenship || null, flag: a.flag?.href || null,
      stance: a.stance?.text || null,
      team: a.association?.name || null,
      style: (a.styles || []).map((x) => x.text).join(", ") || null,
      weightClass: a.weightClass?.text || null,
      espn: (a.links || []).find((l) => (l.rel || []).includes("playercard"))?.href || null,
      career: {
        slpm: s.strikeLPM ?? null, strAcc: s.strikeAccuracy ?? null,
        tdAvg: s.takedownAvg ?? null, tdAcc: s.takedownAccuracy ?? null,
        subAvg: s.submissionAvg ?? null
      }
    });
  } catch (e) {
    res.setHeader("cache-control", "no-store");
    res.status(502).json({ error: String(e.message || e) });
  }
}
