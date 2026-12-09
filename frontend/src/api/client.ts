import { goToLogin } from "./auth";

export interface Breed {
  breed_id:string; name:string; species:"cattle"|"buffalo"; origin:string|null;
  names:{hi:string|null;mr:string|null}; photo:{url:string;credit:string;license:string;sourceUrl?:string;licenseUrl?:string|null;resized?:boolean}|null;
}
export interface Detail extends Breed { description?:string|null; primary_use:string|null; traits:string[]; source:string|null; verified:boolean }
export interface Prediction { breed_id:string; breed_name:string; confidence:number }
export interface Result { request_id:string; status:"ok"|"unsure"; species:Breed["species"]; predictions:Prediction[]; model_version:string; latency_ms:number }
export async function request<T>(path:string, init?:RequestInit):Promise<T>{
  const response=await fetch("/api/"+path,init);
  if(response.status===401){goToLogin();throw new Error("UNAUTHENTICATED")}
  if(!response.ok){const body=await response.json().catch(()=>null);throw new Error(body?.error?.code|| (typeof body?.detail==="string" ? body.detail : "INTERNAL"))}
  return response.json();
}
export function predict(image:Blob){ const body=new FormData();body.append("image",image,"scan.jpg");return request<Result>("predict",{method:"POST",body}) }

