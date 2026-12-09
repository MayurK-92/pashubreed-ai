import type { Scan } from "../db/history";

export async function syncScan(scan: Scan, accountId: string) {
  const bytes = new Uint8Array(await scan.image.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  const response = await fetch("/api/scans/" + encodeURIComponent(scan.id), {
    method: "PUT", headers: {"Content-Type": "application/json"},
    body: JSON.stringify({accountId, createdAt: scan.createdAt, status: scan.status, result:scan.result,
      errorCode:scan.errorCode, image:btoa(binary)}),
  });
  if (!response.ok) throw new Error("Scan could not synchronize.");
}
