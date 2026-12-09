import type { Scan } from "../db/history";
import type { translator } from "./language";

export function displayAnimalName(scan: Scan, l: ReturnType<typeof translator>) {
  const id = scan.id.slice(0, 8);
  return scan.animalName === "Animal " + id
    ? l("Animal {id}", {id})
    : scan.animalName;
}

export function asciiDigits(value: string) {
  return value.replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - "०".charCodeAt(0)));
}
