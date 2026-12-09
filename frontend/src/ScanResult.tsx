import { displayAnimalName } from "./i18n/records";
import { useLanguage } from "./i18n/language";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, BookOpen, CircleCheck, Layers, Maximize, RotateCcw, Upload } from "lucide-react";
import { request, type Breed, type Detail } from "./api/client";
import type { Scan } from "./db/history";
import { RegistrationProgress } from "./RegistrationProgress";
import "./scan-result.css";

const girCharacteristics = [
  "Long, drooping ears",
  "Characteristic curved horns",
  "Prominent convex forehead",
  "Reddish or mottled coat",
];

export function ScanResult({scan, photo}: {
  scan: Scan & {result: NonNullable<Scan["result"]>};
  photo: (className: string) => ReactNode;

}) {
  const {lang, l} = useLanguage();
  const registrationUrl = "/register?scan=" + encodeURIComponent(scan.id);
  const prediction = scan.result.predictions[0];
  const [breed, setBreed] = useState<Detail>();
  const [detailState, setDetailState] = useState<"loading" | "ready" | "error">("loading");
  const imageDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    request<Detail>("breeds/" + encodeURIComponent(prediction.breed_id), {signal: controller.signal})
      .then(detail => { setBreed(detail); setDetailState("ready"); })
      .catch(() => { if (!controller.signal.aborted) setDetailState("error"); });
    return () => controller.abort();
  }, [prediction.breed_id]);

  const percent = (value: number) => new Intl.NumberFormat(lang, {style:"percent", minimumFractionDigits:1, maximumFractionDigits:1}).format(value);
  const species = (value: Breed["species"]) => value === "cattle" ? l("Cattle") : l("Buffalo");
  const facts = breed?.verified ? breed : undefined;
  const characteristics = prediction.breed_id === "gir" ? girCharacteristics : facts?.traits ?? [];

  return <>
    <header className="scan-result-heading">
      <h1>{l("Breed Recognition Result")}</h1>
      <p>{l("AI-identified breed with confidence score and details.")}</p>
    </header>
    <RegistrationProgress stage={scan.animalDetails ? "registered" : "result"}/>
    <div className="scan-result-grid">
      <div>
        <div className="scan-result-photo">
          {photo("scan-result-image")}
          <button type="button" aria-label={l("Enlarge photo")} onClick={() => imageDialog.current?.showModal()}><Maximize /></button>
        </div>
        <div className="scan-result-photo-actions">
          <a className="button" href="/capture"><RotateCcw />{l("Try Another Image")}</a>
          <a className="button solid" href="/capture#upload"><Upload />{l("Upload New Image")}</a>
        </div>
      </div>
      <div className="scan-result-details">
        <div className="scan-result-summary">
          <div>
            <span className="scan-result-label"><CircleCheck />{scan.status === "unsure" ? l("Possible Breed Match") : l("Predicted Breed")}</span>
            <h2>{l(prediction.breed_name)}</h2>
            <p><strong>{l("Species:")}</strong> {species(scan.result.species)}</p>
          </div>
          <div className="scan-result-confidence">
            <span>{l("Confidence")}</span><strong>{percent(prediction.confidence)}</strong>
            <progress aria-label={l("Prediction confidence")} max={1} value={prediction.confidence}/>
          </div>
        </div>
        {scan.status === "unsure" && <p className="scan-result-unsure">{l("The model is unsure. Review the alternatives or try a clearer side-view photo.")}</p>}
        <section className="scan-result-panel">
          <h2><Layers />{l("Alternative Predictions")}</h2>
          {scan.result.predictions.length > 1 ? <ul className="scan-result-alternatives">
            {scan.result.predictions.slice(1).map(item => <li key={item.breed_id}><span>{l(item.breed_name)}</span><strong>{percent(item.confidence)}</strong></li>)}
          </ul> : <p>{l("No alternative predictions returned.")}</p>}
        </section>
        <section className="scan-result-panel">
          <h2><BookOpen />{l("About {breed}", {breed:l(prediction.breed_name)})}</h2>
          <div className="scan-result-facts">
            <p>{facts?.description ? l(facts.description) : l("No verified description available.")}</p>
            <div className="scan-result-characteristics">
              <h3>{l("Breed Characteristics")}</h3>
              {characteristics.length > 0 ? <ul>{characteristics.map(trait => <li key={trait}>{l(trait)}</li>)}</ul> :
                detailState === "loading" ? <p role="status">{l("Loading characteristics…")}</p> : <p>{l("No verified characteristics available.")}</p>}
            </div>
            {facts?.source && <a className="scan-result-source" href={facts.source}>{l("Breed information source")}</a>}
          </div>
        </section>
        {scan.animalName && <p role="status">{l("Registered:")} {displayAnimalName(scan, l)}{scan.confirmedBreedName ? " · " + l(scan.confirmedBreedName) : ""}</p>}
        <div className="scan-result-register">
          <a className="button solid" href={registrationUrl}>{scan.animalName ? l("Update Registration") : l("Next")}<ArrowRight /></a>
        </div>
      </div>
    </div>
    <dialog className="scan-result-dialog" ref={imageDialog} aria-label={l("Enlarged animal photo")}>
      {photo("scan-result-enlarged")}<form method="dialog"><button>{l("Close photo")}</button></form>
    </dialog>
  </>;
}
