import { LanguageSelect, useLanguage } from "./i18n/language";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { BookOpen, ChartNoAxesColumnIncreasing, ChevronDown, CircleUserRound, Download, Eye, EyeOff, House, Image, KeyRound, Layers, Pencil, ScanLine, Search, Settings, Users } from "lucide-react";
import { authAction, goToLogin, type Account } from "./api/auth";
import type { Result } from "./api/client";
import "./admin.css";

const pages = [
  ["dashboard","Dashboard",House], ["users","Users",Users], ["records","Animal Records",Layers],
  ["predictions","Predictions",ScanLine], ["breeds","Breeds",BookOpen],
  ["analytics","Analytics",ChartNoAxesColumnIncreasing], ["settings","Settings",Settings],
] as const;
type Person = {id:string;username:string;active:number;created_at:number|null};
type RecordRow = {id:string;scan_id:string;account_id:string;username:string;breed_id:string;created_at:number|null;archived:number;details:Record<string,string>};
type ScanRow = {scan_id:string;account_id:string;username:string;created_at:number;outcome:string;result:Result|null;error_code:string|null;registration_id:string|null;decision:string|null;notes:string|null;reviewed_breed:string|null;reviewer:string|null;reviewed_at:number|null};
type BreedRow = {breed_id:string;name:string;species:string;origin:string|null;description?:string;primary_use:string|null;traits:string[];source:string|null;photo:{url:string;credit:string;license:string}|null;archived:boolean};
type Data = {users:Person[];records:RecordRow[];scans:ScanRow[];breeds:BreedRow[];classes:string[];model:Record<string,unknown>;upload_mb:number;
  audit:{id:number;username:string;action:string;resource:string;created_at:number}[]};
type Modal = {kind:"user"; row?:Person; edit:boolean} | {kind:"record";row:RecordRow;edit:boolean}
  | {kind:"scan";row:ScanRow} | {kind:"breed";row?:BreedRow;edit:boolean} | {kind:"password"};

async function api<T>(path:string, method="GET", body?:unknown):Promise<T> {
  const response = await fetch("/api/admin/" + path, {
    method, cache:"no-store", headers:body ? {"Content-Type":"application/json"} : undefined, body:body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 401) goToLogin();
  const data = await response.json();
  if (!response.ok) {
    throw new Error(typeof data.detail === "string" ? data.detail : Array.isArray(data.detail) ?
      "Check the information you entered and try again." : "Request failed.");
  }
  return data;
}

const outcomes: Record<string, string> = {done:"Identified", unsure:"Not Sure", failed:"Failed"};
const top = (scan?:ScanRow) => scan?.result?.predictions[0];
const locationOf = (row:RecordRow) => [row.details.village,row.details.district,row.details.state].filter(Boolean).join(", ");
const needsReview = (scan:ScanRow) => (scan.outcome==="unsure" && !scan.decision) || scan.decision==="new_image" || scan.decision==="unresolved";

function Table({headers,rows,limit=12}:{headers:string[];rows:ReactNode[][];limit?:number}) {
  const {lang, l} = useLanguage();
  const [page,setPage]=useState(0);
  const max=Math.max(0,Math.ceil(rows.length/limit)-1);
  const current=Math.min(page,max);
  return <div className="animal-records-table">
    <div className="animal-records-scroll" tabIndex={0} role="region" aria-label={l("Data table")}><table><thead><tr>{headers.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows.slice(current*limit,(current+1)*limit).map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}
        {!rows.length&&<tr><td colSpan={headers.length}>{l("No matching records.")}</td></tr>}</tbody></table></div>
    <div className="animal-records-pagination"><span>{l("{count} records", {count:rows.length.toLocaleString(lang)})}</span>{max>0&&<div>
      <button disabled={!current} onClick={()=>setPage(current-1)}>{l("Previous")}</button><span>{current+1} / {max+1}</span><button disabled={current===max} onClick={()=>setPage(current+1)}>{l("Next")}</button>
    </div>}</div>
  </div>;
}

function Metrics({items}:{items:[string,number|string][]}) {
  const {lang} = useLanguage();
  return <div className="admin-metrics">{items.map(([label,value])=><div className="dash-stat" key={label}><div><strong>{typeof value === "number" ? value.toLocaleString(lang) : value}</strong><span>{label}</span></div></div>)}</div>;
}

function download(name:string, rows:(string|number)[][]) {
  const value = rows.map(row=>row.map(cell=>'"'+String(cell).replace(/^\s*[=+@\-]/, match=>"'"+match).replaceAll('"','""')+'"').join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob([value],{type:"text/csv;charset=utf-8"}));
  const link=document.createElement("a");link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function Photo({row,scans}:{row:{account_id:string;scan_id:string};scans:ScanRow[]}) {
  const {l} = useLanguage();
  return scans.some(s=>s.scan_id===row.scan_id&&s.account_id===row.account_id) ?
    <img className="animal-records-photo" src={`/api/admin/scans/${row.account_id}/${row.scan_id}/image`} loading="lazy" alt={l("Animal scan")}/> : <span>{l("Not synced")}</span>;
}

const detailFields = [
  ["animalId","Animal ID"],["sex","Sex"],["age","Age (months)"],["owner","Owner"],["mobile","Mobile"],
  ["earTag","Ear tag"],["village","Village"],["state","State"],["district","District"],["notes","Notes"],
] as const;

function NewPasswordField({name, label}: {name: "replacement" | "confirm"; label: string}) {
  const {l} = useLanguage();
  const [visible, setVisible] = useState(false);
  const id = "admin-password-" + name;
  const fieldName = name === "confirm" ? "confirmation password" : "new password";
  return <div className="admin-password-field">
    <label htmlFor={id}>{label}</label>
    <div className="admin-password-input">
      <input id={id} name={name} type={visible ? "text" : "password"} required minLength={12} maxLength={128} autoComplete="new-password"/>
      <button type="button" aria-controls={id} aria-label={(visible ? l("Hide ") : l("Show ")) + l(fieldName)}
        onClick={() => setVisible(previous => !previous)}>
        {visible ? <EyeOff aria-hidden="true"/> : <Eye aria-hidden="true"/>}
      </button>
    </div>
  </div>;
}

export function AdminApp({account}:{account:Account}) {
  const {lang, l} = useLanguage();
  const date = (value: number | null, seconds = false) => value == null ? "—"
    : new Date(value * (seconds ? 1000 : 1)).toLocaleDateString(lang);
  const rate = (n: number, d: number) => d ? new Intl.NumberFormat(lang, {
    style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1,
  }).format(n/d) : "—";
  const outcome = (key: string) => l(outcomes[key] ?? key);
  const speciesLabel = (key?: string) => key === "cattle" ? l("Cattle") : key === "buffalo" ? l("Buffalo") : l("Unknown");
  const decisions: Record<string, string> = {confirmed: "Confirmed", corrected: "Corrected", new_image: "New image requested", unresolved: "Unresolved"};
  const decisionLabel = (key: string) => l(decisions[key] ?? key);
  const auditLabel = (action: string) => {
    const review = /^Prediction review: (\w+)( \(.+\))?$/.exec(action);
    return review ? l("Prediction review: {decision}", {decision: decisionLabel(review[1])}) + (review[2] ?? "") : l(action);
  };
  const page=pages.find(([route])=>location.pathname===`/admin/${route}`)?.[0] ?? "dashboard";
  const query=new URLSearchParams(location.search);
  const [data,setData]=useState<Data>();
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [modal,setModal]=useState<Modal>();
  const [busy,setBusy]=useState(false);
  const [modalError,setModalError]=useState("");
  const [fullRecord,setFullRecord]=useState<Record<string,string>>();
  const [search,setSearch]=useState("");
  const [breed,setBreed]=useState("");
  const [species,setSpecies]=useState("");
  const [state,setState]=useState("");
  const [person,setPerson]=useState(query.get("user")||"");
  const [status,setStatus]=useState("");
  const [reviewStatus,setReviewStatus]=useState("");
  const [from,setFrom]=useState("");
  const [to,setTo]=useState("");
  const dialog=useRef<HTMLDialogElement>(null);
  const detailRequest=useRef(0);

  async function load() {
    setError("");
    try {setData(await api<Data>("data"));}
    catch(e){setError((e as Error).message);}
  }
  useEffect(()=>{void load()},[]);

  function open(value:Modal) {
    setModal(value);setModalError("");setFullRecord(undefined);dialog.current?.showModal();
    const generation = ++detailRequest.current;
    if(value.kind==="record") api<Record<string,string>>("records/"+value.row.id)
      .then(details=>{if(generation===detailRequest.current)setFullRecord(details);})
      .catch(e=>{if(generation===detailRequest.current)setModalError(e.message);});
  }

  async function mutate(event:FormEvent<HTMLFormElement>, path:string, payload:(f:FormData)=>unknown, method="PUT") {
    event.preventDefault();
    setBusy(true);setModalError("");setMessage("");
    try {
      await api(path,method,payload(new FormData(event.currentTarget)));
      if(path==="password"){location.replace("/login");return;}
      dialog.current?.close();setMessage(l("Changes saved."));await load();
    } catch(e){setModalError((e as Error).message);}
    finally{setBusy(false);}
  }

  const name=(id:string|null|undefined)=>l(data?.breeds.find(item=>item.breed_id===id)?.name || id || "—");
  const includes=(...parts:(string|undefined)[])=>parts.join(" ").toLowerCase().includes(search.trim().toLowerCase());
  const inRange=(value:number|null)=> (!from&&!to) || (value!==null&&(!from||value>=new Date(from+"T00:00:00").getTime())&&(!to||value<=new Date(to+"T23:59:59.999").getTime()));
  const records=data?.records ?? [];
  const scans=data?.scans ?? [];
  const activeRecords=records.filter(row=>!row.archived);
  const scanFor=(row:RecordRow)=>scans.find(s=>s.account_id===row.account_id&&s.scan_id===row.scan_id);
  const matchingRecords=records.filter(row=>includes(row.details.animalId,row.details.owner,name(row.breed_id),locationOf(row), l(row.details.state), l(row.details.district))&&
    (!breed||row.breed_id===breed)&&(!species||data?.breeds.find(b=>b.breed_id===row.breed_id)?.species===species)&&
    (!state||row.details.state===state)&&(!person||row.account_id===person)&&inRange(row.created_at));
  const matchingScans=scans.filter(row=>includes(row.scan_id,top(row)?.breed_name,l(top(row)?.breed_name ?? ""),row.username)&&(!breed||top(row)?.breed_id===breed)&&
    (!species||row.result?.species===species)&&(!person||row.account_id===person)&&inRange(row.created_at)&&
    (!state||records.some(record=>record.id===row.registration_id&&record.details.state===state)));
  const scanCounts=(items:ScanRow[]):[string,number][]=>[[l("Total Scans"),items.length],...["done","unsure","failed"].map(key=>[outcome(key),items.filter(s=>s.outcome===key).length] as [string,number])];
  const image=(row:RecordRow|ScanRow)=><Photo row={row} scans={scans}/>;
  const input=(label:string,value:string,onChange:(value:string)=>void,type="text")=><label>{label}<input type={type} value={value} onChange={e=>onChange(e.target.value)}/></label>;
  const select=(label:string,value:string,onChange:(value:string)=>void,options:[string,string][],placeholder:string)=><label>{label}<select value={value} onChange={e=>onChange(e.target.value)}><option value="">{placeholder}</option>{options.map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label>;
  const filters=(withState:boolean)=><div className="admin-filters">
    {input(l("Search"),search,setSearch)}
    {select(l("Breed"),breed,setBreed,data!.breeds.map(b=>[b.breed_id,l(b.name)]),l("All breeds"))}
    {select(l("Species"),species,setSpecies,[["cattle",l("Cattle")],["buffalo",l("Buffalo")]],l("All species"))}
    {withState&&select(l("State"),state,setState,[...new Set(records.map(r=>r.details.state).filter(Boolean))].sort().map(s=>[s,l(s)]),l("All states"))}
    {select(l("Field worker"),person,setPerson,data!.users.map(u=>[u.id,u.username]),l("All users"))}
    {input(l("From"),from,setFrom,"date")}{input(l("To"),to,setTo,"date")}
  </div>;
  const editButton=(value:Modal, label=l("View"))=>{
    const Icon = label === l("View") ? Eye : label === l("Edit") ? Pencil : null;
    return <button type="button" className={Icon ? "admin-icon-action" : undefined} aria-label={Icon ? label : undefined}
      title={Icon ? label : undefined} onClick={()=>open(value)}>{Icon ? <Icon aria-hidden="true"/> : label}</button>;
  };
  const heading=(title:string,description:string,action?:ReactNode)=><header className="admin-heading"><div><h1>{title}</h1><p>{description}</p></div>{action}</header>;

  function content() {
    if(!data)return null;
    if(page==="dashboard")return <>
      <header className="admin-registry-heading">
        <div className="registry-intro">
          <time>{new Date().toLocaleDateString(lang,{dateStyle:"full"})}</time>
          <h1>{l("Registry overview")}</h1>
          <p>{l("Track animal registrations, monitor field activity, and review uncertain breed predictions.")}</p>
        </div>
      </header>
      <Metrics items={[[l("Total Registered Animals"),activeRecords.length],[l("Total Field Workers"),data.users.length],[l("Total Scans"),scans.length],[l("Needs Review"),scans.filter(needsReview).length]]}/>
      <div className="admin-heading"><h2>{l("Recent registrations")}</h2><a href="/admin/records">{l("View All")}</a></div>
      <Table headers={[l("Animal ID"),l("Image"),l("Breed"),l("Registered by"),l("Registration date"),l("Action")]} rows={activeRecords.slice(0,5).map(r=>[r.details.animalId||"—",image(r),name(r.breed_id),r.username,date(r.created_at),editButton({kind:"record",row:r,edit:false})])}/>
      <h2>{l("Needs Review")}</h2>
      {scans.some(needsReview)?<Table headers={[l("Image"),l("Predicted breed"),l("Reason"),l("Submitted by"),l("Action")]} rows={scans.filter(needsReview).slice(0,5).map(s=>[image(s),l(top(s)?.breed_name || "—"),s.decision?.replace("_"," ")||l("Uncertain prediction"),s.username,editButton({kind:"scan",row:s},l("Review"))])}/>:<div className="field-empty">{l("Nothing to review.")}</div>}
    </>;
    if(page==="users")return <>
      {heading(l("User Management"),l("Manage field worker accounts and activity."),editButton({kind:"user",edit:true},l("Add User")))}
      <div className="admin-filters">{input(l("Search username or ID"),search,setSearch)}{select(l("Account status"),status,setStatus,[["active",l("Active")],["inactive",l("Inactive")]],l("All statuses"))}</div>
      <Table headers={[l("User ID"),l("Username"),l("Total scans"),l("Animal registrations"),l("Account creation date"),l("Status"),l("Actions")]} rows={data.users.filter(u=>includes(u.username,u.id)&&(!status||(status==="active")===!!u.active)).map(u=>[
        <code>{u.id}</code>,u.username,scans.filter(s=>s.account_id===u.id).length,records.filter(r=>r.account_id===u.id).length,date(u.created_at,true),u.active?l("Active"):l("Inactive"),
        <div className="admin-actions">{editButton({kind:"user",row:u,edit:false})}{editButton({kind:"user",row:u,edit:true},l("Edit"))}</div>,
      ])}/>
    </>;
    if(page==="records")return <>
      {heading(l("Animal Records"),l("Centralized registrations from field workers."),<button onClick={()=>download("animal-records.csv",[[l("Animal ID"),l("Breed"),l("Age (months)"),l("Owner"),l("Location"),l("Registered by"),l("Registration date"),l("Status")],...matchingRecords.filter(r=>status==="archived"?r.archived:!r.archived).map(r=>[r.details.animalId,name(r.breed_id),r.details.age,r.details.owner,[r.details.village,l(r.details.district ?? ""),l(r.details.state ?? "")].filter(Boolean).join(", "),r.username,date(r.created_at),r.archived?l("Archived"):l("Active")])])}>{l("Export CSV")}</button>)}
      {filters(true)}
      {select(l("Record status"),status,setStatus,[["archived",l("Archived")]],l("Active"))}
      <Table headers={[l("Animal ID"),l("Image"),l("Confirmed breed"),l("Age"),l("Owner"),l("Location"),l("Registered by"),l("Registration date"),l("Actions")]} rows={matchingRecords.filter(r=>status==="archived"?r.archived:!r.archived).map(r=>[
        r.details.animalId||"—",image(r),name(r.breed_id),r.details.age||"—",r.details.owner,[r.details.village,l(r.details.district ?? ""),l(r.details.state ?? "")].filter(Boolean).join(", "),r.username,date(r.created_at),
        <div className="admin-actions">{editButton({kind:"record",row:r,edit:false})}{editButton({kind:"record",row:r,edit:true},l("Edit"))}</div>,
      ])}/>
    </>;
    if(page==="predictions")return <>
      {heading(l("Predictions"),l("Review scan outcomes and corrections across field workers."))}
      <Metrics items={scanCounts(matchingScans)}/>
      {filters(false)}
      {select(l("Review status"),reviewStatus,setReviewStatus,[["pending",l("Pending")],["confirmed",l("Confirmed")],["corrected",l("Corrected")],["new_image",l("New image requested")],["unresolved",l("Unresolved")]],l("All review statuses"))}
      <div className="admin-actions">{[["",l("All Scans")],["done",l("Identified")],["unsure",l("Not Sure")],["failed",l("Failed")],["review",l("Needs Review")]].map(([key,label])=><button key={label} aria-pressed={status===key} onClick={()=>setStatus(key)}>{label}</button>)}</div>
      <Table headers={[l("Image"),l("Predicted breed"),l("Confidence"),l("Outcome"),l("Scanned by"),l("Scan date"),l("Registration"),l("Review"),l("Actions")]} rows={matchingScans.filter(s=>(!status||(status==="review"?needsReview(s):status===s.outcome))&&
        (!reviewStatus || (s.decision || (needsReview(s)?"pending":""))===reviewStatus)).map(s=>[
        image(s),l(top(s)?.breed_name || "—"),top(s)?rate(top(s)!.confidence,1):"—",outcome(s.outcome),s.username,date(s.created_at),s.registration_id?l("Registered"):l("Not registered"),s.decision ? decisionLabel(s.decision) : needsReview(s) ? l("Pending") : "—",editButton({kind:"scan",row:s},l("View / Review")),
      ])}/>
    </>;
    if(page==="breeds")return <>
      {heading(l("Breed Management"),l("New guide entries do not change which breeds the model can predict."),editButton({kind:"breed",edit:true},l("Add Guide Breed")))}
      <div className="admin-filters">{input(l("Search breeds"),search,setSearch)}{select(l("Species"),species,setSpecies,[["cattle",l("Cattle")],["buffalo",l("Buffalo")]],l("All species"))}
        {select(l("Guide status"),status,setStatus,[["archived",l("Archived")]],l("All active breeds"))}</div>
      <Table headers={[l("Breed name"),l("Species"),l("Native region"),l("Actions")]} rows={data.breeds.filter(b=>includes(b.name,l(b.name),b.origin||"",l(b.origin ?? ""))&&(!species||b.species===species)&&
        (status==="archived"?b.archived:!b.archived)).map(b=>[
          <span>{l(b.name)}{!data.classes.includes(b.breed_id)&&<small className="admin-guide-only">{l("Guide only")}</small>}</span>,speciesLabel(b.species),l(b.origin||"—"),
          <div className="admin-actions">{editButton({kind:"breed",row:b,edit:false})}{editButton({kind:"breed",row:b,edit:true},l("Edit"))}</div>,
        ])}/>
    </>;
    if(page==="analytics"){
      const animals=matchingRecords.filter(r=>!r.archived);
      const tally=(keys:string[])=>Object.entries(keys.reduce<Record<string,number>>((counts,key)=>{counts[key]=(counts[key]??0)+1;return counts;},{}));
      const chart=(title:string,keys:string[],byDate=false)=>{
        const buckets=tally(keys);
        if(!byDate) buckets.sort(([a,x],[b,y])=>y-x||a.localeCompare(b));
        return {title,buckets,total:keys.length};
      };
      const metrics:[string,number|string][]=[[l("Total Scans"),matchingScans.length],[l("Total Registered Animals"),animals.length],
        [l("Active Field Workers"),new Set([...matchingScans,...animals].map(s=>s.account_id)).size],
        [l("Registration Rate"),rate(matchingScans.filter(s=>animals.some(r=>r.id===s.registration_id)).length,matchingScans.length)]];
      const sections=[
        {title:l("Activity & outcomes"),charts:[
          chart(l("Scan Activity"),matchingScans.map(s=>date(s.created_at)),true),
          chart(l("Registration Trends"),animals.map(r=>date(r.created_at)),true),
          chart(l("Scan Outcomes"),matchingScans.map(s=>outcome(s.outcome))),
          chart(l("Prediction Review Outcomes"),matchingScans.filter(s=>s.decision||needsReview(s)).map(s=>s.decision ? decisionLabel(s.decision) : l("Pending"))),
        ]},
        {title:l("Breed & location"),charts:[
          chart(l("Identified Breeds"),matchingScans.flatMap(s=>top(s) ? [l(top(s)!.breed_name)] : [])),
          chart(l("Registered Breeds"),animals.map(r=>name(r.breed_id))),
          chart(l("Species Distribution"),animals.map(r=>speciesLabel(data.breeds.find(b=>b.breed_id===r.breed_id)?.species))),
          chart(l("Regional Distribution"),animals.map(r=>l(r.details.state || "Unknown"))),
        ]},
        {title:l("Field worker activity"),charts:[
          chart(l("Scans by Field Worker"),matchingScans.map(s=>s.username)),
          chart(l("Registrations by Field Worker"),animals.map(r=>r.username)),
        ]},
      ];
      const exportAnalytics=()=>{
        const appliedFilters=[
          [l("Search"),search.trim()],[l("Breed"),breed ? name(breed) : ""],[l("Species"),species],[l("State"),state],
          [l("Field worker"),data.users.find(user=>user.id===person)?.username ?? person],[l("From"),from],[l("To"),to],
        ].filter(([,value])=>value);
        download("analytics.csv",[
          [l("Section"),l("Metric"),l("Category"),l("Value")],
          ...appliedFilters.map(([label,value])=>[l("Filters"),label,"",value]),
          ...metrics.map(([label,value])=>[l("Overview"),label,"",value]),
          ...sections.flatMap(section=>section.charts.flatMap(({title,buckets})=>
            buckets.length ? buckets.map(([label,count])=>[section.title,title,label,count]) : [[section.title,title,l("No matching data"),""]]
          )),
        ]);
      };
      return <div className="admin-analytics">{heading(l("Analytics"),l("Track scans, registrations, and field worker activity."),<button className="admin-analytics-export" onClick={exportAnalytics}><Download size={18} aria-hidden="true"/>{l("Export CSV")}</button>)}
        {filters(true)}
        <section className="admin-analytics-section"><h2>{l("Overview")}</h2>
          <div className="admin-analytics-metrics">{metrics.map(([label,value],index)=>{
            const Icon=[ScanLine,Layers,Users,ChartNoAxesColumnIncreasing][index];
            return <div className="dash-panel admin-analytics-metric" key={label}><span className="admin-metric-icon"><Icon size={19} aria-hidden="true"/></span>
              <dl><dt>{label}</dt><dd>{typeof value==="number"?value.toLocaleString(lang):value}</dd></dl>
            </div>;
          })}</div>
        </section>
        {sections.map(section=><section className="admin-analytics-section" key={section.title}><h2>{section.title}</h2>
          <div className="dash-analytics-grid">{section.charts.map(({title,buckets,total})=>
            <section className="dash-panel admin-chart" key={title}><h3>{title}</h3>
              {buckets.length ? buckets.slice(0,12).map(([label,count])=><div className="admin-chart-row" key={label}>
                <div><span>{label}</span><strong>{count.toLocaleString(lang)}</strong></div>
                <progress aria-label={label} max={total} value={count}/>
              </div>) : <p className="admin-chart-empty">{l("No matching data")}</p>}
            </section>
          )}</div>
        </section>)}
      </div>;
    }
    const threshold = data.model.unsure_threshold;
    return <>{heading(l("Settings"),l("Manage your account and view application configuration."))}
      <div className="admin-settings-grid">
        <section className="dash-panel admin-setting-card" id="profile">
          <h2><CircleUserRound aria-hidden="true"/>{l("Account")}</h2>
          <dl><dt>{l("Username")}</dt><dd>{account.username}</dd><dt>{l("Role")}</dt><dd>{l("Administrator")}</dd></dl>
          <button type="button" onClick={()=>open({kind:"password"})}><KeyRound aria-hidden="true"/>{l("Change Password")}</button>
        </section>
        <section className="dash-panel admin-setting-card admin-setting-recognition">
          <h2><ScanLine aria-hidden="true"/>{l("Recognition")}</h2>
          <dl><dt>{l("Active model")}</dt><dd>{String(data.model.model_version??l("Unavailable"))}</dd>
            <dt>{l("Unsure threshold")}</dt><dd>{typeof threshold==="number" ? rate(threshold,1) : l("Unavailable")}</dd>
            <dt>{l("Manual review")}</dt><dd>{l("Uncertain scans and requests")}</dd></dl>
          <h3>{l("Supported breeds (")}{data.classes.length})</h3>
          {data.classes.length ? <ul className="admin-setting-breeds">{data.classes.map(id=><li key={id}>{name(id)}</li>)}</ul> : <p>{l("No model classes available.")}</p>}
        </section>
        <section className="dash-panel admin-setting-card">
          <h2><Image aria-hidden="true"/>{l("Image uploads")}</h2>
          <dl><dt>{l("Formats")}</dt><dd>JPEG, PNG, WebP</dd><dt>{l("Maximum size")}</dt><dd>{data.upload_mb} MB</dd></dl>
          <p>{l("Images must be readable and meet the minimum size requirements.")}</p>
        </section>
      </div>
      <section className="admin-audit" aria-labelledby="admin-audit-title">
        <div className="admin-heading"><div><h2 id="admin-audit-title">{l("Audit Logs")}</h2><p>{l("Administrative changes and account activity.")}</p></div>
          <label className="animal-records-search admin-audit-search"><Search aria-hidden="true"/>
            <input type="search" aria-label={l("Search audit history")} placeholder={l("Search audit history")} value={search} onChange={event=>setSearch(event.target.value)}/>
          </label></div>
        <Table headers={[l("Administrator"),l("Action"),l("Resource"),l("Timestamp")]} rows={data.audit.filter(a=>includes(a.username,a.action,auditLabel(a.action),a.resource)).map(a=>[a.username,auditLabel(a.action),a.resource,new Date(a.created_at*1000).toLocaleString(lang)])}/>
      </section>
    </>;
  }

  function dialogContent() {
    if(!modal || !data)return null;
    const text=(label:string,key:string,value="",required=false,type="text")=><label>{label}<input name={key} defaultValue={value} required={required} type={type}/></label>;
    const options=()=>data.breeds.map(b=><option key={b.breed_id} value={b.breed_id}>{l(b.name)}{b.archived ? " (" + l("archived") + ")" : ""}</option>);
    const submit=<button className="solid" disabled={busy}>{busy?l("Saving…"):l("Save Changes")}</button>;
    const fields=(items:[string,ReactNode][]) => <dl className="admin-detail">{items.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value||"—"}</dd></div>)}</dl>;
    if(modal.kind==="password")return <form onSubmit={event=>{
      event.preventDefault();
      const fields=new FormData(event.currentTarget);
      if(fields.get("replacement")!==fields.get("confirm")){
        setModalError(l("The new passwords do not match."));
        return;
      }
      void mutate(event,"password",f=>({current:f.get("current"),replacement:f.get("replacement")}),"POST");
    }}>
      <h2>{l("Change Password")}</h2>
      <input type="hidden" name="username" autoComplete="username" value={account.username}/>
      <label>{l("Current password")}<input name="current" type="password" required maxLength={128} autoComplete="current-password"/></label>
      <NewPasswordField name="replacement" label={l("New password (12+ characters)")}/>
      <NewPasswordField name="confirm" label={l("Confirm new password")}/>
      {submit}
    </form>;
    if(modal.kind==="user"){
      const u=modal.row;
      if(!modal.edit&&u)return <><h2>{u.username}</h2>{fields([[l("User ID"),u.id],[l("Status"),u.active?l("Active"):l("Inactive")],[l("Created"),date(u.created_at,true)]])}
        <div className="admin-actions"><a className="button" href={`/admin/records?user=${u.id}`}>{l("Animal Records")}</a><a className="button" href={`/admin/predictions?user=${u.id}`}>{l("Predictions")}</a></div>
        <Table headers={[l("Recent scan"),l("Outcome"),l("Date")]} rows={scans.filter(s=>s.account_id===u.id).slice(0,5).map(s=>[l(top(s)?.breed_name || "—"),outcome(s.outcome),date(s.created_at)])}/></>;
      return <form onSubmit={e=>void mutate(e,"users/"+(u?.id||"new"),f=>({username:String(f.get("username")).trim().toLowerCase(),password:f.get("password")||null,active:f.has("active")}))}>
        <h2>{u?l("Edit Field Worker"):l("Add Field Worker")}</h2>{text(l("Username"),"username",u?.username,true)}
        {text(u?l("New password (leave blank to keep current)"):l("Password (8+ characters)"),"password","",!u,"password")}
        <label className="admin-check"><input name="active" type="checkbox" defaultChecked={u?!!u.active:true}/>{l("Active account")}</label>{submit}
      </form>;
    }
    if(modal.kind==="record"){
      const r=modal.row;
      if(!modal.edit)return <><h2>{l("Animal record")}</h2>{image(r)}{fields([
        [l("Confirmed breed"),name(r.breed_id)],[l("Original AI prediction"),l(top(scanFor(r))?.breed_name || "Not synced")],[l("Registered by"),r.username],[l("Date"),date(r.created_at)],
        ...detailFields.map(([key,label])=>[l(label),["sex","state","district"].includes(key) ? l(fullRecord?.[key]||r.details[key]||"") : fullRecord?.[key]||r.details[key]] as [string,ReactNode]),
      ])}</>;
      if(!fullRecord)return <p>{l("Loading registration details…")}</p>;
      return <form onSubmit={e=>void mutate(e,"records/"+r.id,f=>({breed_id:f.get("breed"),archived:f.has("archived"),
        details:Object.fromEntries(detailFields.map(([key])=>[key,f.get(key)]))}))}>
        <h2>{l("Edit Animal Record")}</h2><label>{l("Confirmed breed")}<select name="breed" defaultValue={r.breed_id}>{options()}</select></label>
        <div className="admin-form-grid">{detailFields.map(([key,label])=>key==="sex"?<label key={key}>{l("Sex")}<select name={key} defaultValue={fullRecord[key]}><option value="Female">{l("Female")}</option><option value="Male">{l("Male")}</option></select></label>:
          <div key={key}>{text(l(label),key,fullRecord[key],!["animalId","earTag","notes"].includes(key))}</div>)}</div>
        <label className="admin-check"><input type="checkbox" name="archived" defaultChecked={!!r.archived}/>{l("Archived")}</label>{submit}
      </form>;
    }
    if(modal.kind==="scan"){
      const s=modal.row;
      return <form onSubmit={e=>void mutate(e,`reviews/${s.account_id}/${s.scan_id}`,f=>({decision:f.get("decision"),breed_id:f.get("breed")||null,notes:f.get("notes")}))}>
        <h2>{l("Prediction details")}</h2>{image(s)}{fields([[l("Scan ID"),s.scan_id],[l("Outcome"),outcome(s.outcome)],[l("Failure reason"),l(s.error_code ?? "")],[l("Species"),s.result ? speciesLabel(s.result.species) : undefined],[l("Uploaded by"),s.username],
          [l("Scan date"),date(s.created_at)],[l("Registration"),s.registration_id],[l("User correction"),name(records.find(r=>r.id===s.registration_id)?.breed_id)],[l("Reviewer"),s.reviewer],[l("Reviewed on"),date(s.reviewed_at,true)]])}
        {s.result&&<ul>{s.result.predictions.map(p=><li key={p.breed_id}>{l(p.breed_name)}: {rate(p.confidence,1)}</li>)}</ul>}
        <label>{l("Review decision")}<select name="decision" defaultValue={s.decision||"unresolved"}><option value="unresolved">{l("Mark as unresolved")}</option>
          {s.result&&<option value="confirmed">{l("Confirm predicted breed")}</option>}<option value="corrected">{l("Correct breed")}</option><option value="new_image">{l("Request a new image")}</option></select></label>
        <label>{l("Corrected breed")}<select name="breed" defaultValue={s.reviewed_breed||""}><option value="">{l("Select if correcting")}</option>{options()}</select></label>
        <label>{l("Review notes")}<textarea name="notes" defaultValue={s.notes||""} maxLength={1000}/></label>{submit}
      </form>;
    }
    const b=modal.row;
    if(!modal.edit&&b)return <><h2>{l(b.name)}</h2>{fields([[l("Species"),speciesLabel(b.species)],[l("Native region"),l(b.origin ?? "")],[l("Description"),l(b.description ?? "")],[l("Characteristics"),b.traits.map(trait=>l(trait)).join(", ")],[l("Primary use"),l(b.primary_use ?? "")],[l("Model support"),data.classes.includes(b.breed_id)?l("Supported"):l("Guide only")]])}
      {b.photo&&<img className="admin-breed-reference" src={b.photo.url} alt={l(b.name)}/>}
      {b.source&&<a href={b.source}>{l("Information source")}</a>}</>;
    return <form onSubmit={e=>void mutate(e,"breeds/"+(b?.breed_id||"new"),f=>({
      ...Object.fromEntries(f),source:f.get("source")||null,photo_url:f.get("photo_url")||null,
      traits:String(f.get("traits")).split("\n").map(t=>t.trim()).filter(Boolean),archived:f.has("archived"),
    }))}>
      <h2>{b?l("Edit Breed"):l("Add Guide Breed")}</h2>{!b&&<p>{l("Added to the Breed Guide only. The trained model will not predict this breed.")}</p>}{text(l("Breed name"),"name",b?.name,true)}
      <label>{l("Species")}<select name="species" defaultValue={b?.species}><option value="cattle">{l("Cattle")}</option><option value="buffalo">{l("Buffalo")}</option></select></label>
      {text(l("Native region"),"origin",b?.origin||"")}{text(l("Primary use"),"primary_use",b?.primary_use||"")}
      <label>{l("Description")}<textarea name="description" defaultValue={b?.description}/></label>
      <label>{l("Physical, coat, horn and ear characteristics (one per line)")}<textarea name="traits" defaultValue={b?.traits.join("\n")}/></label>
      {text(l("Information source URL"),"source",b?.source||"",false,"url")}{text(l("Reference image URL"),"photo_url",b?.photo?.url,false,"url")}
      {text(l("Photo credit"),"photo_credit",b?.photo?.credit)}{text(l("Photo license"),"photo_license",b?.photo?.license)}
      <label className="admin-check"><input type="checkbox" name="archived" defaultChecked={b?.archived}/>{l("Archived")}</label>{submit}
    </form>;
  }

  return <div className="dash-shell admin-shell"><header className="dash-header"><div className="dash-bar">
    <a className="dash-brand" href="/admin/dashboard"><img src="/login-mark.png" alt=""/>PashuBreed-AI</a>
    <div className="dash-account"><details className="dash-menu"><summary aria-label={l("Admin profile")}><CircleUserRound/>{account.username}<ChevronDown className="dash-menu-chevron"/></summary>
      <div className="dash-menu-panel admin-profile"><LanguageSelect id="admin-language"/>
      <button onClick={()=>void authAction("logout").then(()=>location.replace("/login")).catch(()=>setError(l("Could not log out.")))}>{l("Logout")}</button></div>
    </details></div>
    <nav className="dash-nav" aria-label={l("Admin navigation")}>{pages.map(([route,label,Icon])=><a key={route} href={`/admin/${route}`} aria-current={page===route?"page":undefined}><Icon/>{l(label)}</a>)}</nav>
  </div></header><main className="dash-main admin-main">
    {error&&<p role="alert">{l(error)} <button onClick={()=>void load()}>{l("Retry")}</button></p>}
    {!data&&!error&&<p role="status">{l("Loading administration data…")}</p>}
    {message&&<p role="status">{l(message)}</p>}
    {content()}
  </main><dialog className="animal-record-dialog admin-dialog" ref={dialog} onClose={()=>{detailRequest.current++;setModal(undefined);}} onCancel={e=>{if(busy)e.preventDefault();}} aria-label={l("Administrative details")}>
    <div className="animal-record-dialog-content">
      <button type="button" className="admin-close" disabled={busy} onClick={()=>dialog.current?.close()}>{l("Close")}</button>
      {dialogContent()}{modalError&&<p role="alert">{l(modalError)}</p>}
    </div>
  </dialog></div>;
}
