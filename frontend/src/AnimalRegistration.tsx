import { useLanguage } from "./i18n/language";
import { asciiDigits } from "./i18n/records";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, CircleCheck } from "lucide-react";
import { request, type Breed, type Result } from "./api/client";
import type { AnimalDetails, Scan } from "./db/history";
import { RegistrationProgress } from "./RegistrationProgress";
import indiaRegions from "./india-regions.json";

const states = [...indiaRegions].sort((a, b) => a.name.localeCompare(b.name, "en"));

const emptyDetails: AnimalDetails = {
  animalId: "", sex: "", age: "", owner: "", mobile: "", earTag: "", village: "", state: "", district: "", notes: "",
};

export function AnimalRegistration({scan, photo, save, changeBreed, onSaved, onClose}: {
  scan: Scan & {result: Result};
  photo: ReactNode;
  save: (scan: Scan) => Promise<void>;
  changeBreed: boolean;
  onSaved?: (message: string) => void;
  onClose?: () => void;
}) {
  const {lang, l} = useLanguage();
  const predicted = scan.result.predictions[0];
  const [details, setDetails] = useState(() => (onSaved && scan.animalDetails) || scan.registrationDraft?.details || scan.animalDetails || {
    ...emptyDetails, animalId: scan.animalName ?? "",
  });
  const [breedId, setBreedId] = useState((onSaved && scan.confirmedBreedId) || scan.registrationDraft?.breedId || scan.confirmedBreedId || predicted.breed_id);
  const [changing, setChanging] = useState(changeBreed);
  const [catalog, setCatalog] = useState<Breed[]>([]);
  const [review, setReview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState<{id: string}>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [serverVersion, setServerVersion] = useState<string>();
  const [archived, setArchived] = useState(false);
  const breed = catalog.find(item => item.breed_id === breedId);
  const breedName = breed?.name ?? (breedId === scan.confirmedBreedId ? scan.confirmedBreedName : predicted.breed_name);
  const species = breed?.species ?? (breedId === scan.confirmedBreedId ? scan.animalSpecies : scan.result.species);
  const resultUrl = "/result/" + encodeURIComponent(scan.id);
  const selectedState = states.find(state => state.name === details.state);
  const districts = [...(selectedState?.districts ?? [])].sort((a, b) => a.name.localeCompare(b.name, "en"));

  useEffect(() => {
    const controller = new AbortController();
    request<{details: AnimalDetails;breed_id:string;version:string;archived:boolean}|null>(
      "registrations/" + encodeURIComponent(scan.id), {signal:controller.signal},
    ).then(current => {
      if (controller.signal.aborted) return;
      if (current && (onSaved || !scan.registrationDraft)) {
        setDetails(current.details);
        setBreedId(current.breed_id);
      }
      setArchived(!!current?.archived);
      setServerVersion(current?.version ?? "");
    }).catch(() => {if (!controller.signal.aborted) setError("Could not check the saved registration. Reopen the form to retry.");});
    return () => controller.abort();
  }, [scan.id]);

  useEffect(() => {
    if ((!changing && breedId === predicted.breed_id) || catalog.length) return;
    const controller = new AbortController();
    request<{breeds: Breed[]}>("breeds", {signal: controller.signal})
      .then(data => setCatalog(data.breeds))
      .catch(() => { if (!controller.signal.aborted) setError("Could not load the breed list."); });
    return () => controller.abort();
  }, [changing, breedId, predicted.breed_id, catalog.length]);

  function update(key: keyof AnimalDetails, value: string) {
    setDetails(previous => ({...previous, [key]: key === "mobile" || key === "age" ? asciiDigits(value) : value}));
    setMessage("");
  }

  const fields = [
    ["animalId", l("Animal ID"), l("Enter animal ID")],
    ["sex", l("Sex"), l("Select sex")],
    ["age", l("Age (Months)"), l("Enter age")],
    ["owner", l("Owner Name"), l("Enter owner name")],
    ["mobile", l("Mobile Number"), l("Enter mobile number")],
    ["earTag", l("Ear Tag / Scan ID"), l("Enter ear tag or scan ID")],
    ["village", l("Village"), l("Enter village")],
    ["state", l("State"), l("Enter state")],
    ["district", l("District"), l("Enter district")],
  ] as const;

  async function persist(draft: boolean, values = details) {
    if (saving || (!draft && (serverVersion === undefined || archived || (breedId !== predicted.breed_id && !breed)))) return;
    setSaving(true);
    setMessage("");
    setError("");
    try {
      if (draft) {
        await save({...scan, registrationDraft: {details: values, breedId}});
        setMessage("Draft saved on this device.");
      } else {
        const saved = await request<{id: string}>("registrations/" + encodeURIComponent(scan.id), {
          method: "PUT", headers: {"Content-Type":"application/json"},
          body: JSON.stringify({breed_id: breedId, details: values, version:serverVersion}),
        });
        try {
          await save({...scan, animalDetails: values, registrationDraft: undefined,
            animalName: values.animalId || values.earTag || scan.animalName || "Animal " + scan.id.slice(0, 8),
            animalSpecies: species, confirmedBreedId: breedId, confirmedBreedName: breedName});
        } catch {
          const warning = l("Registration is saved in the database, but Records could not be updated on this device.");
          if (onSaved) {
            onSaved(warning);
            return;
          }
          setMessage(warning);
        }
        if (onSaved) onSaved(scan.animalName ? l("Changes saved.") : l("Animal registered."));
        else setReceipt(saved);
      }
    } catch (failure) {
      setError(draft ? l("Could not save the draft on this device. Try again.") :
        failure instanceof Error && failure.message !== "INTERNAL" ? failure.message : l("Could not save the registration to the database. Try again."));
    } finally {
      setSaving(false);
    }
  }

  function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = {...details};
    for (const key of Object.keys(trimmed) as (keyof AnimalDetails)[]) trimmed[key] = trimmed[key].trim();
    if (![trimmed.owner, trimmed.village, trimmed.state, trimmed.district].every(Boolean)) {
      setError(l("Enter an owner name, village, state, and district."));
      return;
    }
    setDetails(trimmed);
    setError("");
    setMessage("");
    if (onSaved) void persist(false, trimmed);
    else setReview(true);
  }

  if (receipt) return <div className="animal-registration">
    <RegistrationProgress stage="registered"/>
    <section className="animal-form-card animal-receipt" aria-labelledby="registration-success">
      <CircleCheck aria-hidden="true"/>
      <h1 id="registration-success" tabIndex={-1} ref={heading => heading?.focus()}>{l("Registration successful")}</h1>
      <p>{l("The animal’s details were saved to the database.")}</p>
      <dl className="animal-review-grid">
        <div><dt>{l("Registration ID")}</dt><dd>{receipt.id}</dd></div>
        <div><dt>{l("Breed")}</dt><dd>{l(breedName ?? "")}</dd></div>
        <div><dt>{l("Location")}</dt><dd>{details.village}, {l(details.district)}, {l(details.state)}</dd></div>
      </dl>
      {message && <p role="status">{l(message)}</p>}
      <div className="actions"><a className="button" href="/history">{l("View Records")}</a>
        <a className="button solid" href="/capture">{l("Register Another Animal")}<ArrowRight/></a></div>
    </section>
  </div>;

  return <div className="animal-registration">
    {!onSaved && <><header><h1>{l("Register Animal")}</h1><p>{l("Review detected breed and complete the animal registration details.")}</p></header>
      <RegistrationProgress stage={review ? "review" : "details"}/></>}
    <div className="animal-breed-summary">
      {photo}
      <div>
        <h2>{breedId === predicted.breed_id ? l("Detected Breed") : l("Selected Breed")}: {l(breedName ?? "")} <CircleCheck aria-hidden="true"/></h2>
        <p>{l("Species:")} <strong>{species === "buffalo" ? l("Buffalo") : l("Cattle")}</strong></p>
        <p>{l(breedId === predicted.breed_id ? "AI confidence" : "AI confidence for {breed}", {breed:l(predicted.breed_name)})}: <strong>{new Intl.NumberFormat(lang, {style:"percent", minimumFractionDigits:1, maximumFractionDigits:1}).format(predicted.confidence)}</strong></p>
        {changing && !review && <label>{l("Choose breed")}<select value={breedId} disabled={!catalog.length || saving} onChange={event => setBreedId(event.target.value)}>
          {!catalog.length && <option value={breedId}>{l(breedName ?? "")}</option>}
          {catalog.map(item => <option key={item.breed_id} value={item.breed_id}>{(lang !== "en" && item.names[lang]) || l(item.name)}</option>)}
        </select></label>}
      </div>
      {!review && <button type="button" className="animal-link-button" onClick={() => {setChanging(!changing); setError("");}}>{changing ? l("Done") : l("Change")}</button>}
    </div>
    <section className="animal-form-card">
      <h2>{review ? l("Confirm & Register") : l("Animal Details")}</h2>
      {review ? <div className="animal-form-content">
        <dl className="animal-review-grid">{fields.filter(([key]) => details[key]).map(([key, label]) =>
          <div key={key}><dt>{label}</dt><dd>{key === "sex" || key === "state" || key === "district" ? l(details[key]) : key === "age" ? new Intl.NumberFormat(lang).format(Number(details.age)) : details[key]}</dd></div>)}</dl>
        {details.notes && <p><strong>{l("Notes:")}</strong> {details.notes}</p>}
        {error && <p role="alert">{l(error)}</p>}
        <div className="animal-form-actions">
          <button type="button" className="animal-link-button" disabled={saving} onClick={() => {setReview(false);setError("");}}><ArrowLeft/>{l("Back")}</button>
          <button type="button" className="solid" disabled={saving || archived || (breedId !== predicted.breed_id && !breed)} onClick={() => void persist(false)}><Check/>{saving ? l("Saving…") : l("Confirm & Register")}</button>
        </div>
      </div> : <form className="animal-form-content" onSubmit={next} aria-busy={saving}>
        <fieldset disabled={serverVersion === undefined || archived || saving}>
        {archived && <p role="status">{l("This registration was archived by an administrator.")}</p>}
        <div className="animal-form-grid">{fields.map(([key, label, placeholder]) => {
          const required = key !== "animalId" && key !== "earTag";
          return <label key={key}><span>{label}{required ? <b aria-hidden="true"> *</b> : " " + l("(Optional)")}</span>
            {key === "state" ? <select required value={details.state} onChange={event => {
              const state = event.target.value;
              setDetails(previous => ({...previous, state, district:""}));
              setMessage("");
            }}>
              <option value="">{l("Select state or union territory")}</option>
              {details.state && !selectedState && <option>{details.state}</option>}
              {states.map(state => <option key={state.code} value={state.name}>{l(state.name)}</option>)}
            </select> : key === "district" ? <select required disabled={!details.state} value={details.district} onChange={event => update("district", event.target.value)}>
              <option value="">{details.state ? l("Select district") : l("Select a state first")}</option>
              {details.district && !districts.some(district => district.name === details.district) && <option>{details.district}</option>}
              {districts.map(district => <option key={district.code} value={district.name}>{l(district.name)}</option>)}
            </select> : key === "sex" ? <select required value={details.sex} onChange={event => update("sex", event.target.value)}><option value="">{l("Select sex")}</option><option value="Female">{l("Female")}</option><option value="Male">{l("Male")}</option></select> :
              <input required={required} placeholder={placeholder} value={details[key]} onChange={event => update(key, event.target.value)}
                type={key === "mobile" ? "tel" : "text"}
                inputMode={key === "age" || key === "mobile" ? "numeric" : undefined}
                pattern={key === "mobile" ? "[0-9]{10}" : key === "age" ? "[0-9]+" : undefined}
                title={key === "mobile" ? l("Enter a 10-digit mobile number") : undefined} maxLength={key === "mobile" ? 10 : 100}/>}
          </label>;
        })}</div>
        <label>{l("Notes (Optional)")}<textarea placeholder={l("Additional notes")} rows={2} maxLength={1000} value={details.notes} onChange={event => update("notes", event.target.value)}/></label>
        </fieldset>
        {message && <p role="status">{l(message)}</p>}
        {error && <p role="alert">{l(error)}</p>}
        <div className="animal-form-actions">
          {onSaved ? <>
            <button type="button" className="animal-link-button" disabled={saving} onClick={onClose}>{l("Cancel")}</button>
            <button type="submit" className="solid" disabled={saving || archived || serverVersion === undefined || (breedId !== predicted.breed_id && !breed)}>{saving ? l("Saving…") : scan.animalName ? l("Save Changes") : l("Confirm & Register")}</button>
          </> : <>
            <a className="button animal-link-button" href={resultUrl}><ArrowLeft/>{l("Back")}</a>
            <button type="button" disabled={saving} onClick={() => void persist(true)}>{l("Save as Draft")}</button>
            <button type="submit" className="solid" disabled={saving || archived || serverVersion === undefined}>{l("Next")}<ArrowRight/></button>
          </>}
        </div>
      </form>}
    </section>
  </div>;
}
