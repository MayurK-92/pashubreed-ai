import { languageOf, translator } from "./i18n/language";
import { ArrowRight, ArrowUpRight, Camera, CircleCheck, Images, Tags } from "lucide-react";
import type { Scan } from "./db/history";
import "./dashboard.css";

export function dashboardStats(rows: Scan[]) {
  const identified = rows.filter(row => row.status === "done");
  return {
    rate: rows.length ? identified.length / rows.length : null,
    breeds: new Set(identified.flatMap(row => row.result?.predictions[0]?.breed_id ?? [])).size,
  };
}

function Stats({rows, lang}: {rows: Scan[]; lang: string}) {
  const l = translator(languageOf(lang));
  const number = new Intl.NumberFormat(lang);
  const {rate, breeds} = dashboardStats(rows);
  const percent = rate === null ? "—" : new Intl.NumberFormat(lang, {
    style: "percent", maximumFractionDigits: 1,
  }).format(rate);
  const stats = [
    [number.format(rows.length), l("Total Records"), Images],
    [percent, l("Identification Rate"), CircleCheck],
    [number.format(breeds), l("Breeds Identified"), Tags],
  ] as const;
  return <div className="dash-stats">{stats.map(([value, label, Icon]) =>
    <div className="dash-stat" key={label}><Icon aria-hidden="true"/><div><strong>{value}</strong><span>{label}</span></div></div>
  )}</div>;
}

export function Analytics({rows, lang}: {rows: Scan[]; lang: string}) {
  const l = translator(languageOf(lang));
  const number = new Intl.NumberFormat(lang);
  const outcomes = [
    [l("Identified"), "done"], [l("Not sure"), "unsure"], [l("Failed"), "failed"],
  ] as const;
  const date = new Intl.DateTimeFormat(lang, {dateStyle: "medium"});
  const trend = new Map<string, number>();
  for (const row of rows) {
    const day = date.format(row.createdAt);
    trend.set(day, (trend.get(day) ?? 0) + 1);
  }
  return <section className="dash-analytics">
    <Stats rows={rows} lang={lang} />
    <p>{l("Based on saved records on this device. Identification rate is the share marked identified, not measured accuracy.")}</p>
    {rows.length > 0 && <div className="dash-analytics-grid"><div className="dash-panel"><h2>{l("Scan outcomes")}</h2>
      {outcomes.map(([label, status]) => {
        const count = rows.filter(row => row.status === status).length;
        return <div className="score" key={status}><div><span>{label}</span><strong>{number.format(count)}</strong></div>
          <progress aria-label={label} max={rows.length} value={count}/></div>;
      })}</div>
      <div className="dash-panel"><h2>{l("Records by day")}</h2><ul>
        {Array.from(trend).slice(0, 7).map(([day, count]) => <li key={day}><span>{day}</span><strong>{number.format(count)}</strong></li>)}
      </ul></div></div>}
    {!rows.length && <p>{l("No scans saved yet.")}</p>}
  </section>;
}

const homeCopy = {
  en: {
    title: "Identify a livestock breed", intro: "Start with a photo of one animal. Review its likely breed before saving a registration.",
    capture: "Capture or Upload", latest: "Latest scan", empty: "No scans yet",
    tip: "For your first scan, photograph one animal side-on in daylight, with its head and whole body in the frame.",
    done: "Likely match", unsure: "Needs review", failed: "Scan failed", scan: "Animal scan",
    loading: "Loading saved scans…", error: "Could not load saved scans.", retry: "Try again"
  },
  hi: {
    title: "पशु की नस्ल पहचानें", intro: "एक पशु की फ़ोटो लें। पंजीकरण सहेजने से पहले संभावित नस्ल की जाँच करें।",
    capture: "फ़ोटो लें या अपलोड करें", latest: "सबसे हाल का स्कैन", empty: "अभी कोई स्कैन नहीं है",
    tip: "पहले स्कैन के लिए दिन के उजाले में एक पशु की बगल से फ़ोटो लें। सिर और पूरा शरीर फ़्रेम में रखें।",
    done: "संभावित मिलान", unsure: "जाँच आवश्यक", failed: "स्कैन विफल", scan: "पशु स्कैन",
    loading: "स्कैन लोड हो रहे हैं…", error: "स्कैन लोड नहीं हो सके।", retry: "फिर कोशिश करें"
  },
  mr: {
    title: "जनावराची जात ओळखा", intro: "एका जनावराचा फोटो घ्या. नोंदणी जतन करण्यापूर्वी संभाव्य जात तपासा.",
    capture: "फोटो घ्या किंवा अपलोड करा", latest: "सर्वात अलीकडील स्कॅन", empty: "अद्याप स्कॅन नाहीत",
    tip: "पहिल्या स्कॅनसाठी दिवसाच्या उजेडात एका जनावराचा बाजूने फोटो घ्या. डोके आणि संपूर्ण शरीर चौकटीत ठेवा.",
    done: "संभाव्य जुळणी", unsure: "तपासणी आवश्यक", failed: "स्कॅन अयशस्वी", scan: "जनावराचा स्कॅन",
    loading: "स्कॅन लोड होत आहेत…", error: "स्कॅन लोड करता आले नाहीत.", retry: "पुन्हा प्रयत्न करा"
  }
};

export function Dashboard({rows, lang, loading, error}: {
  username?: string; rows: Scan[]; lang: string; loading: boolean; error: boolean;
}) {
  const l = translator(languageOf(lang));
  const t = homeCopy[lang === "hi" || lang === "mr" ? lang : "en"];
  const latest = rows.reduce<Scan | undefined>((last, row) =>
    !last || row.createdAt > last.createdAt ? row : last, undefined);
  const latestBreed = latest?.confirmedBreedName || latest?.result?.predictions[0]?.breed_name;
  const latestLabel = latestBreed ? l(latestBreed)
    : latest?.animalDetails?.animalId || latest?.animalDetails?.earTag || t.scan;

  return <div className="registry-home">
    <header className="registry-hero">
      <div className="registry-intro">
        <time>{new Date().toLocaleDateString(lang, {weekday:"long", month:"long", day:"numeric"})}</time>
        <h1>{t.title}</h1><p>{t.intro}</p>
        <a className="registry-capture" href="/capture"><Camera aria-hidden="true"/>{t.capture}<ArrowRight size={18} aria-hidden="true"/></a>
      </div>
      <div className="registry-hero-photo"><img src="/gir.jpg" alt=""/></div>
    </header>
    <section className="registry-desk">
      <h2>{t.latest}</h2>
        {error ? <p role="alert">{t.error} <a href="/">{t.retry}</a></p> :
          loading ? <p role="status">{t.loading}</p> :
          latest ? <a className="registry-result" href={"/result/"+latest.id}>
            <span className="record-list-status" data-status={latest.status}>{t[latest.status]}</span>
            <strong>{latestLabel}</strong>
            <time>{new Date(latest.createdAt).toLocaleString(lang,{dateStyle:"medium",timeStyle:"short"})}</time>
            <ArrowUpRight aria-hidden="true"/>
          </a> : <div className="registry-tip"><Camera aria-hidden="true"/><div><strong>{t.empty}</strong><p>{t.tip}</p></div></div>}
    </section>
  </div>;
}
