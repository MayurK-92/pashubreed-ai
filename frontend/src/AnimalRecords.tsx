import { useLanguage } from "./i18n/language";
import { displayAnimalName } from "./i18n/records";
import { useRef, useState, type ReactNode } from "react";
import { Database, Download, Eye, Pencil, Plus, Search, X } from "lucide-react";
import type { Scan } from "./db/history";
import { AnimalRegistration } from "./AnimalRegistration";
import "./animal-records.css";

const columns = ["#", "AnimalID", "Image", "Breed", "Age", "Owner", "Location", "Registration date", "Actions"];
const pageSize = 10;
const breedOf = (row: Scan) => row.confirmedBreedName || row.result?.predictions[0]?.breed_name || "";
const locationOf = (row: Scan) => [row.animalDetails?.village, row.animalDetails?.district, row.animalDetails?.state].filter(Boolean).join(", ");

export function AnimalRecords({rows, lang, loading, error, photo, onExport, save}: {
  rows: Scan[]; lang: string; loading: boolean; error: boolean;
  photo: (row: Scan) => ReactNode; onExport: (rows: Scan[]) => void;
  save: (row: Scan) => Promise<void>;
}) {
  const {l} = useLanguage();
  const [search, setSearch] = useState("");
  const [breed, setBreed] = useState("");
  const [state, setState] = useState("");
  const [all, setAll] = useState(false);
  const [page, setPage] = useState(0);
  const [selection, setSelection] = useState<{row: Scan; mode: "view" | "edit"}>();
  const [notice, setNotice] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const number = new Intl.NumberFormat(lang);
  const localizedLocation = (row: Scan) => [row.animalDetails?.village, l(row.animalDetails?.district ?? ""), l(row.animalDetails?.state ?? "")].filter(Boolean).join(", ");
  const records = all ? rows : rows.filter(row => row.animalName);
  const breeds = [...new Set(records.map(breedOf).filter(Boolean))].sort();
  const states = [...new Set(records.flatMap(row => row.animalDetails?.state || []))].sort();
  const term = search.trim().toLowerCase();
  const matches = records.filter(row =>
    (!breed || breedOf(row) === breed) && (!state || row.animalDetails?.state === state) &&
    [row.animalName, row.animalDetails?.animalId, row.animalDetails?.earTag, row.animalDetails?.owner, breedOf(row), l(breedOf(row)), locationOf(row), localizedLocation(row)]
      .some(value => (value ?? "").toLowerCase().includes(term))
  );
  const totalPages = Math.max(1, Math.ceil(matches.length / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const offset = currentPage * pageSize;
  const format = new Intl.DateTimeFormat(lang, {dateStyle:"medium"});
  const selected = selection && (rows.find(row => row.id === selection.row.id) ?? selection.row);
  const details = selected?.animalDetails;

  function openRecord(row: Scan, mode: "view" | "edit") {
    setSelection({row, mode});
    setNotice("");
    dialog.current?.showModal();
  }

  return <div className="animal-records">
    <header className="animal-records-header">
      <Database aria-hidden="true"/>
      <div><h1>{l("Animal Records")}</h1><p>{l("View and manage animal records saved on this device.")}</p></div>
      <a className="button solid" href="/capture"><Plus/>{l("Register New Animal")}</a>
    </header>
    <div className="animal-records-controls">
      <label className="animal-records-search"><Search aria-hidden="true"/><input aria-label={l("Search records")} placeholder={l("Search by Animal ID, owner, breed, or village")} value={search}
        onChange={event => {setSearch(event.target.value); setPage(0);}}/></label>
      <select aria-label={l("Filter by breed")} value={breed} onChange={event => {setBreed(event.target.value); setPage(0);}}>
        <option value="">{l("All breeds")}</option>{breeds.map(name => <option key={name} value={name}>{l(name)}</option>)}
      </select>
      <select aria-label={l("Filter by state")} value={state} onChange={event => {setState(event.target.value); setPage(0);}}>
        <option value="">{l("All states")}</option>{states.map(name => <option key={name} value={name}>{l(name)}</option>)}
      </select>
      <button disabled={!matches.length} onClick={() => onExport(matches)}><Download/>{l("Export CSV")}</button>
    </div>
    <label className="animal-records-toggle"><input type="checkbox" checked={all}
      onChange={event => {setAll(event.target.checked); setBreed(""); setState(""); setPage(0);}}/> {l("Include unregistered scans")}</label>
    {notice && <p role="status">{notice}</p>}
    <div className="animal-records-table">
      <div className="animal-records-scroll" tabIndex={0} role="region" aria-label={l("Animal records table")}>
        <table>
          <thead><tr>{columns.map(column => <th key={column} scope="col">{l(column)}</th>)}</tr></thead>
          <tbody>
            {matches.slice(offset, offset + pageSize).map((row, index) => {
              const details = row.animalDetails;
              const label = details?.animalId || displayAnimalName(row, l) || l(breedOf(row)) || l("scan");
              const breedLabel = !row.confirmedBreedName && row.status === "unsure" && breedOf(row) ? l("Possible: ") + l(breedOf(row)) : l(breedOf(row));
              const date = row.animalName ? row.createdAt : undefined;
              return <tr key={row.id}>
                <td>{number.format(offset + index + 1)}</td>
                <td>{details?.animalId || (!details && displayAnimalName(row, l)) || "—"}</td>
                <td>{photo(row)}</td>
                <td>{breedLabel ? <span className="animal-records-breed">{breedLabel}</span> : "—"}</td>
                <td>{details?.age ? l("{age} mo", {age:number.format(Number(details.age))}) : "—"}</td>
                <td>{details?.owner || "—"}</td>
                <td>{localizedLocation(row) || "—"}</td>
                <td>{date !== undefined ? <time dateTime={new Date(date).toISOString()}>{format.format(date)}</time> : "—"}</td>
                <td><div className="animal-records-actions">
                  <button type="button" onClick={() => openRecord(row, "view")} aria-label={l("View ")+label} title={l("View")}><Eye/></button>
                  {!!row.result?.predictions.length && <button type="button" onClick={() => openRecord(row, "edit")} aria-label={(row.animalName ? l("Edit ") : l("Register ")) + label} title={row.animalName ? l("Edit registration") : l("Register")}><Pencil/></button>}
                </div></td>
              </tr>;
            })}
            {!matches.length && <tr><td colSpan={columns.length}>{loading ? l("Loading records…") : error ? l("Could not load records.") : records.length ? l("No records match your filters.") : all ? l("No scans saved yet.") : l("No registered animals yet.")}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="animal-records-pagination">
        <span>{matches.length ? l("Showing {start}–{end} of {total}", {start:number.format(offset + 1), end:number.format(Math.min(offset + pageSize, matches.length)), total:number.format(matches.length)}) : l("0 records")}</span>
        {totalPages > 1 && <div>
          <button disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>{l("Previous")}</button>
          <span>{number.format(currentPage + 1)} / {number.format(totalPages)}</span>
          <button disabled={currentPage + 1 === totalPages} onClick={() => setPage(currentPage + 1)}>{l("Next")}</button>
        </div>}
      </div>
    </div>
    <dialog className="animal-record-dialog" ref={dialog} aria-labelledby="animal-record-dialog-title" onClose={() => setSelection(undefined)}
      onCancel={event => { if (event.currentTarget.querySelector('[aria-busy="true"]')) event.preventDefault(); }}>
      {selected && <div className="animal-record-dialog-content">
        <header>
          <h2 id="animal-record-dialog-title">{selection?.mode === "view" ? l("Animal record") : selected.animalName ? l("Edit registration") : l("Register animal")}</h2>
          {selection?.mode === "view" && <button type="button" aria-label={l("Close record")} onClick={() => dialog.current?.close()}><X/></button>}
        </header>
        {selection?.mode === "edit" && selected.result?.predictions.length ? <AnimalRegistration
          key={selected.id} scan={{...selected,result:selected.result}} photo={photo(selected)}
          changeBreed={false} save={save} onClose={() => dialog.current?.close()}
          onSaved={message => {setNotice(message);dialog.current?.close();}}/> : <>
          <div className="animal-record-dialog-summary">
            {photo(selected)}
            <div><h3>{l(breedOf(selected)) || l("Breed unavailable")}</h3>
              <p>{selected.animalName ? l("Registered") : selected.registrationDraft ? l("Draft") : selected.status === "unsure" ? l("Uncertain prediction") : l("Unregistered scan")}</p>
            </div>
          </div>
          <dl className="animal-record-dialog-facts">
            {[
              [l("Animal ID"), details?.animalId || (details ? undefined : displayAnimalName(selected, l))],
              [l("Ear tag"), details?.earTag], [l("Sex"), l(details?.sex ?? "")],
              [l("Age"), details?.age ? l("{age} months", {age:number.format(Number(details.age))}) : ""],
              [l("Owner"), details?.owner], [l("Mobile number"), details?.mobile],
              [l("Location"), localizedLocation(selected)],
              [selected.animalName ? l("Registration date") : l("Scan date"), format.format(selected.createdAt)],
              [l("Notes"), details?.notes],
            ].map(([label, value]) => value ? <div key={label}><dt>{label}</dt><dd>{value}</dd></div> : null)}
          </dl>
          <div className="actions">
            <button type="button" onClick={() => dialog.current?.close()}>{l("Close")}</button>
          </div>
        </>}
      </div>}
    </dialog>
  </div>;
}
