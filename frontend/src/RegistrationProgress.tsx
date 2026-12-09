import { useLanguage } from "./i18n/language";
import "./animal-registration.css";

const steps = ["Breed Detection", "Animal Details", "Confirm & Register"] as const;

export function RegistrationProgress({stage}: {stage: "result" | "details" | "review" | "registered"}) {
  const {lang, l} = useLanguage();
  const active = stage === "details" ? 1 : stage === "review" ? 2 : -1;
  const completed = stage === "registered" ? 3 : stage === "review" ? 2 : 1;

  return <ol className="animal-steps" aria-label={l("Registration progress")}>
    {steps.map((label, index) => <li key={label} aria-current={active === index ? "step" : undefined} data-complete={index < completed}>
      <span>{(index + 1).toLocaleString(lang)}</span>
      <div><strong>{l(label)}</strong>
        {index < completed ? <small>{l("✓ Completed")}</small> : index === active ? <small>{l("In Progress")}</small> : null}
      </div>
    </li>)}
  </ol>;
}
