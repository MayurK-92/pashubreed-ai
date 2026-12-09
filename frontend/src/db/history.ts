import Dexie, {type Table} from "dexie";
import type {Result} from "../api/client";
export interface Scan {id:string;createdAt:number;image:Blob;lang:string;status:"done"|"unsure"|"failed";result?:Result;errorCode?:string;animalName?:string;animalSpecies?:Result["species"]}
export interface AnimalDetails {
  animalId: string;
  sex: string;
  age: string;
  owner: string;
  mobile: string;
  earTag: string;
  village: string;
  state: string;
  district: string;
  notes: string;
}
export interface Scan {
  confirmedBreedId?: string;
  synchronized?: boolean;
  confirmedBreedName?: string;
  animalDetails?: AnimalDetails;
  registeredAt?: number;
  registrationDraft?: {details: AnimalDetails; breedId: string};
}
export function scanHistory(accountId?: string) {
  const db = new Dexie(accountId ? "pashubreed-" + accountId : "pashubreed");
  db.version(1).stores({scans:"id,createdAt"});
  db.version(2).stores({scans:"id,createdAt,animalName"});
  const scans: Table<Scan, string> = db.table("scans");

  async function save(scan: Scan) {
    await db.transaction("rw", scans, async () => {
      await scans.put(scan);
      const prunable = scans.orderBy("createdAt").filter(row =>
        !row.animalName && !row.registrationDraft && (!accountId || !!row.synchronized));
      const excess = await prunable.count() - 200;
      if (excess > 0) {
        const old = await prunable.limit(excess).primaryKeys();
        await scans.bulkDelete(old);
      }
    });
  }

  return { scans, save, close: () => db.close() };
}
export function csv(rows:Scan[]){
  const header="scan_id,timestamp_iso,status,species,top1_breed,top1_confidence,top2_breed,top2_confidence,top3_breed,top3_confidence,model_version,animal_name,registered_species,confirmed_breed";
  return [header,...rows.map(s=>[s.id,new Date(s.createdAt).toISOString(),s.status,s.result?.species,
    ...[0,1,2].flatMap(i=>[s.result?.predictions[i]?.breed_id,s.result?.predictions[i]?.confidence]),s.result?.model_version,
    s.animalName?.replace(/^([=+\-@\t\r\n])/u, "'$1"),s.animalSpecies,s.confirmedBreedId
  ].map(v=>'"'+String(v??"").replaceAll('"','""')+'"').join(","))].join("\r\n");
}
