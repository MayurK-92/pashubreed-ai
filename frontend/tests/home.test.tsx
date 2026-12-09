import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { App } from "../src/App";
import { Dashboard } from "../src/Dashboard";
import type { Scan } from "../src/db/history";
import { LanguageProvider, translator } from "../src/i18n/language";
import { asciiDigits } from "../src/i18n/records";
import { ScanResult } from "../src/ScanResult";

test("overview distinguishes no data from a saved scan that needs review", () => {
  const render = (rows: Scan[]) => renderToStaticMarkup(<Dashboard rows={rows} lang="en" loading={false} error={false}/>);
  expect(render([])).toContain("No scans yet");
  const markup = render([{id:"example",createdAt:Date.now(),status:"unsure",image:new Blob(),lang:"en",
    animalName:"Animal example",confirmedBreedName:"Jaffarabadi"}]);
  expect(markup).toContain('href="/result/example"');
  expect(markup).toContain("Jaffarabadi");
  expect(markup).not.toContain("Animal example");
  expect(markup).not.toContain("No scans yet");
});
test("home links to each workflow and keeps capture on its own page", () => {
  const markup = renderToStaticMarkup(<App />);
  const navigation = markup.match(/<nav\b[^>]*class="dash-nav"[\s\S]*?<\/nav>/)?.[0];
  expect(navigation).toBeDefined();
  expect(navigation).not.toContain('href="/capture"');
  expect(markup.match(/href="\/capture"/g)).toHaveLength(1);
  for (const route of ["capture", "breeds", "history", "analytics"]) {
    expect(markup).toContain(`href="/${route}"`);
  }
  expect(markup).not.toContain('href="/register"');
  expect(markup).not.toContain('type="file"');
  expect(markup).not.toContain("Recent Records");
  expect(markup).not.toContain("Identification Rate");
});

test("the dedicated page offers capture and upload", () => {
  vi.stubGlobal("location", {pathname: "/capture"});
  let markup: string;
  try {
    markup = renderToStaticMarkup(<App />);
  } finally {
    vi.unstubAllGlobals();
  }
  expect(markup).toContain("Capture from Camera");
  expect(markup).toContain("Choose Image");
  expect(markup.match(/aria-label="Recommended"/g)).toHaveLength(2);
  expect(markup.match(/aria-label="Avoid"/g)).toHaveLength(3);
  const examples = [...markup.matchAll(/class="capture-thumbnail"><img src="([^"]+)"/g)].map(match => match[1]);
  expect(examples).toHaveLength(5);
  expect(new Set(examples).size).toBe(5);
  expect(examples.every(src => src.startsWith("/breed-photos/"))).toBe(true);
  expect(markup.match(/type="file"/g)).toHaveLength(1);
  expect(markup).not.toContain('capture="environment"');
  expect(markup).not.toContain('000123');
});

test.each([
  ["en", "Breed Recognition Result", "Jaffarabadi", "Next"],
  ["hi", "नस्ल पहचान का परिणाम", "जाफ़राबादी", "आगे"],
  ["mr", "जात ओळखीचा निकाल", "जाफराबादी", "पुढे"],
])("the scan result renders in %s and keeps the registration link", (lang, heading, breed, next) => {
  vi.stubGlobal("localStorage", {getItem: () => lang});
  try {
    const scan = {
      id: "scan-example",
      createdAt: 0,
      image: new Blob(),
      lang,
      status: "done" as const,
      result: {
        request_id: "request-example",
        status: "ok" as const,
        species: "buffalo" as const,
        model_version: "test",
        latency_ms: 0,
        predictions: [{breed_id: "jaffarabadi", breed_name: "Jaffarabadi", confidence: 0.938}],
      },
    };
    const html = renderToStaticMarkup(<LanguageProvider><ScanResult scan={scan} photo={() => null}/></LanguageProvider>);
    expect(html).toContain(heading);
    expect(html).toContain(breed);
    expect(html).toContain('href="/register?scan=scan-example">' + next);
    expect(html).not.toContain("&amp;change=");
  } finally {
    vi.unstubAllGlobals();
  }
});

test("language formatting leaves unknown names intact and normalizes Devanagari digits for storage", () => {
  expect(translator("mr")("constructor")).toBe("constructor");
  expect(translator("hi")("Animal {id}", {id: "test"})).toBe("पशु test");
  expect(asciiDigits("२५१55६६६१४")).toBe("2515566614");
});
