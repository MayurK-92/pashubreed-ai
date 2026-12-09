import { LanguageSelect, useLanguage } from "./i18n/language";
import { useEffect, useMemo, useRef, useState } from "react";
import { liveQuery } from "dexie";
import {Camera, Upload, BookOpen, ChartNoAxesColumnIncreasing, CircleUserRound, ChevronDown, House, Layers} from "lucide-react";
import en from "./i18n/en.json";
import hi from "./i18n/hi.json";
import mr from "./i18n/mr.json";
import {request,predict,type Breed,type Detail} from "./api/client";
import "./breed-guide.css";
import breedPhotos from "./breed-photos.json";

const guidePhotos: Record<string, Breed["photo"]> = breedPhotos;
const guidePhoto = (breed: Breed) => breed.photo ?? guidePhotos[breed.breed_id];
import {captureFrame,prepare} from "./api/photo";
import {csv,scanHistory,type Scan} from "./db/history";
import {authAction,type Account} from "./api/auth";
import {Analytics, Dashboard} from "./Dashboard";
import { ScanResult } from "./ScanResult";
import { AnimalRegistration } from "./AnimalRegistration";
import { AnimalRecords } from "./AnimalRecords";
import { syncScan } from "./api/scanSync";
import { CircleCheck, CircleX, Image as ImageIcon, Languages, LogOut } from "lucide-react";

function Photo({blob,alt,style}:{blob:Blob;alt:string;style:string}){
  const [url,setUrl]=useState("");
  useEffect(()=>{const u=URL.createObjectURL(blob);setUrl(u);return()=>URL.revokeObjectURL(u)},[blob]);
  return url?<img src={url} className={style} alt={alt}/>:null;
}
export function App({account}: {account?: Account} = {}){
  const {lang, l} = useLanguage();
  const history = useMemo(() => scanHistory(account?.id), [account?.id]);
  const {scans, save} = history;
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  useEffect(() => () => history.close(), [history]);
  async function logout() {
    setSigningOut(true);
    setLogoutError(false);
    try {
      await authAction("logout");
      location.replace("/login");
    } catch {
      setLogoutError(true);
      setSigningOut(false);
    }
  }
  const t=lang==="hi"?hi:lang==="mr"?mr:en;
  const path=typeof location==="undefined"?"/":location.pathname;
  const [,page="",id=""]=path.split("/");
  const [rows,setRows]=useState<Scan[]>([]),[record,setRecord]=useState<Scan>();
  const [recordsLoading,setRecordsLoading]=useState(true),[recordsError,setRecordsError]=useState(false);
  const [catalog,setCatalog]=useState<Breed[]>([]),[item,setItem]=useState<Detail>();
  const [pending,setPending]=useState<Awaited<ReturnType<typeof prepare>>>();
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(false);
  const [search,setSearch]=useState(""),[species,setSpecies]=useState("");
  const upload=useRef<HTMLInputElement>(null),video=useRef<HTMLVideoElement>(null);
  const [cameraOpen,setCameraOpen]=useState(false);
  const [cameraReady,setCameraReady]=useState(false);
  const [dragOver,setDragOver]=useState(false);
  const query = new URLSearchParams(typeof location === "undefined" ? "" : location.search);
  const registrationScan = page === "register" ? query.get("scan") : null;
  const legacyRegistration = page === "register" && !registrationScan;
  useEffect(() => {
    if (legacyRegistration) location.replace("/capture");
  }, [legacyRegistration]);
  const capturing = page === "capture";
  const showRecords = !page || page === "history" || page === "analytics";
  const [syncPending, setSyncPending] = useState(false);
  const [imageRequests, setImageRequests] = useState<{scan_id:string;notes:string}[]>([]);
  useEffect(() => {
    const accountId = account?.id;
    if (!accountId) return;
    let live = true;
    let running = false;
    async function synchronize() {
      if (!live || running || !navigator.onLine) return;
      running = true;
      try {
        const pending = await scans.filter(row => !row.synchronized).toArray();
        let failed = false;
        for (const row of pending) {
          if (!live) return;
          try { await syncScan(row, accountId!); if (live) await scans.update(row.id,{synchronized:true}); }
          catch { failed = true; }
        }
        if (live) setSyncPending(failed);
        if (!page) {
          const requests = await request<{scan_id:string;notes:string}[]>("scans/requests");
          if (live) setImageRequests(requests);
        }
      } catch { if (live) setSyncPending(true); }
      finally { running = false; }
    }
    void synchronize();
    const timer = window.setInterval(synchronize, 30_000);
    window.addEventListener("online", synchronize);
    return () => { live = false; window.clearInterval(timer); window.removeEventListener("online", synchronize); };
  }, [account?.id, page, scans]);
  const active=useRef(false);
  function message(code:string){switch(code){case "INVALID_FILE":case "FILE_TOO_LARGE":case "LOW_QUALITY":case "NOT_BOVINE":case "INTERNAL":case "missing":case "storage":case "cameraError":case "cameraSecure":return t[code];default:return t.network}}
  useEffect(() => {
    if (!showRecords) return;
    const subscription = liveQuery(() => scans.orderBy("createdAt").reverse().toArray()).subscribe({
      next(result) {
        setRows(result);
        setRecordsLoading(false);
      },
      error() {
        setRecordsError(true);
        setRecordsLoading(false);
      },
    });
    return () => subscription.unsubscribe();
  }, [scans, showRecords]);
  useEffect(()=>{
    let live=true;
    async function load(){
      const scanId = registrationScan || (page === "result" ? id : "");
      if(page!=="breeds"&&(!scanId||record?.id===scanId))return;
      setLoading(true);
      try{
        if(page==="breeds"&&id){const b=await request<Detail>("breeds/"+encodeURIComponent(id));if(live)setItem(b)}
        else if(page==="breeds"){const b=await request<{breeds:Breed[]}>("breeds");if(live)setCatalog(b.breeds)}
        else if(scanId){const r=await scans.get(scanId);if(!r)throw Error("missing");if(live)setRecord(r)}
      }catch(e){if(live)setError((e as Error).message)}
      finally{if(live)setLoading(false)}
    }
    void load();return()=>{live=false}
  },[page,id,registrationScan,record?.id,scans]);
  async function select(file?:File){if(!file||active.current)return;active.current=true;setBusy(true);setPending(undefined);setError("");try{setPending(await prepare(file))}catch(e){setError((e as Error).message)}finally{active.current=false;setBusy(false)}}
  useEffect(()=>{
    if(!cameraOpen||!video.current)return;
    const preview=video.current;
    let stream:MediaStream|undefined;
    let closed=false;
    async function start(){
      try{
        stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:"environment"}}});
        if(closed){stream.getTracks().forEach(track=>track.stop());return}
        preview.srcObject=stream;
        await preview.play();
        if(!closed)setCameraReady(true);
      }catch{
        if(!closed){setError("cameraError");setCameraOpen(false)}
      }
    }
    void start();
    return ()=>{
      closed=true;
      stream?.getTracks().forEach(track=>track.stop());
      preview.srcObject=null;
    };
  },[cameraOpen]);
  function openCamera(){
    if(!window.isSecureContext){setError("cameraSecure");return}
    if(!navigator.mediaDevices?.getUserMedia){setError("cameraError");return}
    setError("");
    setCameraReady(false);
    setCameraOpen(true);
  }
  async function takePhoto(){
    const preview=video.current;
    if(!preview||!cameraReady)return;
    setCameraReady(false);
    try{
      const file=await captureFrame(preview);
      if(video.current!==preview)return;
      setCameraOpen(false);
      await select(file);
    }catch{
      if(video.current!==preview)return;
      setCameraOpen(false);
      setError("cameraError");
    }
  }
  async function submit(){if(!pending||active.current)return;active.current=true;setBusy(true);setError("");
    const scan:Scan={id:crypto.randomUUID(),createdAt:Date.now(),image:pending.image,lang,status:"failed"};
    try{scan.result=await predict(pending.upload);scan.status=scan.result.status==="ok"?"done":"unsure"}catch(e){scan.errorCode=(e as Error).message}
    if (scan.errorCode === "UNAUTHENTICATED") return;
    try {
      await save(scan);
      if (account) {
        void syncScan(scan, account.id).then(() => scans.update(scan.id, {synchronized:true})).catch(() => setSyncPending(true));
      }
    } catch {
      setNotice(true);
    }
    window.history.pushState(null,"","/result/"+scan.id);setRecord(scan);setPending(undefined);setBusy(false);active.current=false;
  }
  useEffect(()=>{const reload=()=>location.reload();window.addEventListener("popstate",reload);return()=>window.removeEventListener("popstate",reload)},[]);
  const links=[["/",l("Home"),House],["/breeds",l("Breed Guide"),BookOpen],["/history",l("Records"),Layers],["/analytics",l("Analytics"),ChartNoAxesColumnIncreasing]] as const;
  const title=page==="result"?t.result:page==="history"?l("Records"):page==="analytics"?l("Analytics"):capturing?l("Capture or Upload"):id?item?.name||t.detail:t.breeds;
  const display=(b:Breed)=>(lang !== "en" && b.names[lang]) || l(b.name);
  const breedQuery=search.trim().toLowerCase();
  const visible=catalog.filter(b=>(!species||b.species===species)&&[display(b),b.name,b.origin,l(b.origin ?? "")].some(value=>value?.toLowerCase().includes(breedQuery)));
  const detailPhoto=item && guidePhoto(item);
  const r=record?.result;
  const photoExamples = [
    {kind:"daylight", photo:breedPhotos.tharparkar, label:l("Good lighting"), tip:l("Use natural daylight so the animal is easy to see."), good:true},
    {kind:"sharp", photo:breedPhotos.umblachery, label:l("Clear, sharp image"), tip:l("Keep the animal in focus and photograph it from the side."), good:true},
    {kind:"crop", photo:breedPhotos.murrah, label:l("Cropped view"), tip:l("Avoid photos that show only the head or part of the body."), good:false},
    {kind:"dark", photo:breedPhotos.kankrej, label:l("Poor lighting"), tip:l("Avoid dark or backlit photos."), good:false},
    {kind:"multiple", photo:breedPhotos.sahiwal, label:l("Multiple animals"), tip:l("Include only one animal per image."), good:false},
  ];
  const scanner = capturing && <div className="dash-scanner">
  {!cameraOpen&&!pending&&<div className="dash-drop" data-over={dragOver} onDragOver={event => {
    event.preventDefault();
    event.dataTransfer.dropEffect = busy || cameraOpen ? "none" : "copy";
    if (!busy && !cameraOpen) setDragOver(true);
  }} onDragLeave={event => {
    if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragOver(false);
  }}
     onDrop={event => { event.preventDefault(); setDragOver(false); if (!busy && !cameraOpen) void select(event.dataTransfer.files[0]); }}>
    <span className="capture-upload-icon"><ImageIcon aria-hidden="true"/></span>
    <p><strong>{l("Drag and drop an image here")}</strong></p>
    <small>{l("JPG, PNG, WebP · Max 8 MB")}</small>
    <div className="capture-actions">
      <button id="upload" className="solid" disabled={busy||cameraOpen} onClick={()=>upload.current?.click()}><Upload/>{l("Choose Image")}</button>
      <span className="capture-divider">{l("or")}</span>
      <button disabled={busy||cameraOpen} onClick={openCamera}><Camera/>{l("Capture from Camera")}</button>
    </div>
  </div>}
  <input hidden ref={upload} type="file" aria-label={t.upload} accept="image/jpeg,image/png,image/webp" onChange={e=>{void select(e.target.files?.[0]);e.target.value=""}}/>
  {cameraOpen&&<section className="scanner-preview" aria-label={t.cameraPreview}>
    <video ref={video} autoPlay muted playsInline aria-label={t.cameraPreview} className="scanner-preview-media"/>
    {!cameraReady&&<p role="status">{t.cameraStarting}</p>}
    <div className="actions">
      <button className="solid" disabled={!cameraReady} onClick={takePhoto}><Camera/>{t.capturePhoto}</button>
      <button autoFocus onClick={()=>setCameraOpen(false)}>{t.cancelCamera}</button>
    </div>
  </section>}
  {pending&&!cameraOpen&&<section className="scanner-preview scanner-photo-preview" aria-label={t.image}>
    <div className="scanner-photo-frame"><Photo style="scanner-preview-media" blob={pending.image} alt={t.image}/></div>
    <div className="actions">
    <button className="solid" disabled={busy} onClick={submit}>{t.send}</button>
    <button disabled={busy} onClick={()=>setPending(undefined)}>{l("Remove photo")}</button>
  </div></section>}
  {busy&&<p role="status">{pending?t.scanning:t.loading}</p>}
  {error&&<p role="alert">{message(error)}</p>}
  </div>;
  return <div className="dash-shell"><header className="dash-header"><div className="dash-bar">
    <a className="dash-brand" href="/"><img src="/login-mark.png" alt=""/>{t.name}</a>
    <nav className="dash-nav" aria-label={l("Main navigation")}>{links.map(([url,label,Icon])=><a key={url} href={url} aria-current={(url==="/"+page||(page==="result"&&url==="/history"))?"page":undefined}><Icon/>{label}</a>)}</nav>
    <div className="dash-account"><details className="dash-menu"><summary aria-label={l("Account menu")}><CircleUserRound aria-hidden="true"/><span className="dash-user">{account?.username || t.language}</span><ChevronDown className="dash-menu-chevron" aria-hidden="true"/></summary>
      <div className="dash-menu-panel"><label htmlFor="account-language"><Languages aria-hidden="true"/>{t.language}</label>
      <LanguageSelect id="account-language"/>
      {account&&<div className="dash-menu-actions"><button type="button" onClick={logout} disabled={signingOut}><LogOut aria-hidden="true"/>{signingOut?l("Logging out…"):l("Log out")}</button></div>}</div>
    </details></div>
  </div></header>
  <main className={page==="breeds"?"dash-main breed-guide":r||registrationScan?"scan-result-main":capturing?"capture-main":!page?"home-main":showRecords?"dash-main":undefined}>
  {page==="breeds"&&id&&<a className="breed-guide-back" href="/breeds">← {t.breeds}</a>}
  {page&&!capturing&&page!=="history"&&!r&&!registrationScan&&!legacyRegistration&&<h1>{page==="breeds"&&item?display(item):title}</h1>}{logoutError&&<p role="alert">{l("Could not log out. Try again.")}</p>}{loading&&<p role="status">{t.loading}</p>}{error&&page&&!capturing&&<p role="alert">{message(error)} <a href={path}>{t.again}</a></p>}{notice&&<p role="alert">{t.storage}</p>}
  {!page&&<Dashboard username={account?.username} rows={rows} lang={lang} loading={recordsLoading} error={recordsError}/>}
  {syncPending&&<p role="status">{l("Some scans are saved only on this device and will retry synchronization.")}</p>}
  {!page&&imageRequests.length>0&&<section><h2>{l("New photo requested")}</h2><ul>{imageRequests.map(item =>
    <li key={item.scan_id}>{item.notes || l("An administrator requested a clearer photo.")} · <a href="/capture">{l("Take or upload a new photo")}</a></li>
  )}</ul></section>}
  {capturing&&
    <div className="capture-layout">
      <div className="capture-workspace">
        <h1>{l("Upload Animal Image")}</h1>
        <p className="lead">{t.intro}</p>
        {scanner}
      </div>
      <section className="capture-guide" aria-labelledby="capture-guide-title">
        <header><ImageIcon aria-hidden="true"/><div>
          <h2 id="capture-guide-title">{l("Image Guidelines")}</h2>
          <p>{t.tip}</p>
        </div></header>
        <div className="capture-examples">
          {photoExamples.map(({kind, photo, label, tip, good}) => {
            const Icon = good ? CircleCheck : CircleX;
            return <figure className={`capture-example is-${kind}`} data-good={good} key={kind}>
              <div className="capture-thumbnail"><img src={photo.url} alt="" /></div>
              <figcaption><strong>{label}</strong><p>{tip}</p></figcaption>
              <Icon className="capture-verdict" role="img" aria-label={good?l("Recommended"):l("Avoid")}/>
            </figure>;
          })}
        </div>
      </section>
    </div>}
  {registrationScan&&record&&(r?.predictions.length ? <AnimalRegistration key={record.id}
    scan={{...record,result:r}} photo={<Photo blob={record.image} style="animal-breed-image" alt={t.image}/>}
    save={save} changeBreed={query.has("change")}/> : <p role="alert">{l("No breed result is available for registration.")} <a href="/capture">{l("Scan another photo")}</a></p>)}
  {page==="analytics"&&(recordsError?<p role="alert">{t.storage}</p>:recordsLoading?<p role="status">{t.loading}</p>:<Analytics rows={rows} lang={lang}/>)}
  {page==="result"&&record&&(r?.predictions.length ? <ScanResult key={record.id}
    scan={{...record,result:r}} photo={className => <Photo blob={record.image} style={className} alt={t.image}/>}/> :
    <article className="record"><span className="stamp failed">{t.failed}</span>
      <Photo blob={record.image} style="scanner-preview-media" alt={t.image}/>
      <p role="alert">{message(record.errorCode||"INTERNAL")}</p>
      <a className="button" href="/capture">{t.retry}</a>
    </article>)}
  {page==="breeds"&&!id&&<><div className="breed-guide-filters"><input type="search" placeholder={l("Search by breed or region")} aria-label={t.search} value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label={t.species} value={species} onChange={e=>setSpecies(e.target.value)}><option value="">{t.all}</option><option value="cattle">{t.cattle}</option><option value="buffalo">{t.buffalo}</option></select></div>
    <div className="breed-guide-grid">{visible.map(b=><a className="breed-guide-card" key={b.breed_id} href={"/breeds/"+encodeURIComponent(b.breed_id)}>
      <div className="breed-guide-media">{guidePhoto(b)?<img loading="lazy" src={guidePhoto(b)?.url} alt=""/>:<ImageIcon aria-hidden="true"/>}</div>
      <div className="breed-guide-card-body"><span className="breed-guide-badge">{t[b.species]}</span><h2>{display(b)}</h2>{b.origin&&<p>{l(b.origin)}</p>}</div>
    </a>)}</div>{!visible.length&&!loading&&!error&&<p className="breed-guide-empty">{t.noMatches}</p>}</>}
  {page==="breeds"&&item&&<article className="breed-guide-detail" data-photo={Boolean(detailPhoto)}>
    {detailPhoto&&<figure><img src={detailPhoto.url} alt={display(item)}/><figcaption>
      {detailPhoto.sourceUrl?<a href={detailPhoto.sourceUrl}>{detailPhoto.credit}</a>:detailPhoto.credit}
      {" · "}{detailPhoto.licenseUrl?<a href={detailPhoto.licenseUrl}>{detailPhoto.license}</a>:detailPhoto.license}
      {detailPhoto.resized && <> · {l("Resized")}</>}
    </figcaption></figure>}
    <div className="breed-guide-facts"><dl><dt>{t.species}</dt><dd>{t[item.species]}</dd><dt>{t.origin}</dt><dd>{l(item.origin || "—")}</dd><dt>{t.use}</dt><dd>{l(item.primary_use || "—")}</dd></dl>
      {item.description&&<p>{l(item.description)}</p>}{item.traits.length>0&&<ul>{item.traits.map((trait,index)=><li key={index}>{l(trait)}</li>)}</ul>}
      {!item.verified&&<p>{t.notVerified}</p>}{item.source&&<a href={item.source}>{t.source} ↗</a>}
    </div>
  </article>}
  {page==="history"&&<AnimalRecords rows={rows} lang={lang} loading={recordsLoading} error={recordsError} save={save}
    photo={row => <Photo blob={row.image} style="animal-records-photo" alt=""/>}
    onExport={selected => {
      const link = document.createElement("a");
      const url = URL.createObjectURL(new Blob([csv(selected)], {type:"text/csv;charset=utf-8"}));
      link.href = url;
      link.download = "pashubreed.csv";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }}/>}
  </main></div>
}
