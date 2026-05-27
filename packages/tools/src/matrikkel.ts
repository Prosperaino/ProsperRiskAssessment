/**
 * Kartverket Matrikkel lookup — two public endpoints, no auth required.
 *
 * Step 1: ws.geonorge.no/adresser/v1/sok  → resolve address to gnr/bnr/kommunenr
 * Step 2: ws.geonorge.no/eiendom/v1/geokoding → confirm matrikkel ID + plot data
 *
 * NOTE: Detailed building data (bygningstype, bruksenhetstype, areal) requires a
 * paid Kartverket API agreement and is NOT available from these public endpoints.
 * The tool returns the official matrikkel IDs, municipality, and a direct link to
 * seeiendom.kartverket.no where megler/agent can look up full register data.
 */

const ADRESSE_API = 'https://ws.geonorge.no/adresser/v1/sok';
const EIENDOM_API = 'https://ws.geonorge.no/eiendom/v1/geokoding';
const TIMEOUT_MS = 8_000;

export interface MatrikkelLookupResult {
  /** Full text of the best-matching registered address */
  resolvedAddress: string;
  /** 4-digit municipality number, e.g. "0301" */
  kommunenummer: string;
  kommunenavn: string;
  gardsnummer: number;
  bruksnummer: number;
  festenummer: number;
  postnummer: string;
  poststed: string;
  /** Official matrikkel number text, e.g. "207/80" */
  matrikkelnummertekst: string | null;
  /** Direct link to Se eiendom for further manual research */
  seeiendomUrl: string;
  /**
   * Explanation of what is and is not available from public endpoints.
   * Agents should include this in their findings so megler understands
   * what requires manual follow-up.
   */
  publicDataNote: string;
  error?: string;
}

interface AdresseApiResponse {
  adresser: Array<{
    adressetekst: string;
    kommunenummer: string;
    kommunenavn: string;
    gardsnummer: number;
    bruksnummer: number;
    festenummer: number;
    postnummer: string;
    poststed: string;
    representasjonspunkt?: { lat: number; lon: number };
  }>;
}

interface EiendomFeature {
  properties: {
    kommunenummer?: string;
    gardsnummer?: number;
    bruksnummer?: number;
    festenummer?: number;
    matrikkelnummertekst?: string;
    objekttype?: string;
  };
}

interface EiendomApiResponse {
  type: string;
  features: EiendomFeature[];
}

async function resolveAddress(address: string) {
  const url =
    `${ADRESSE_API}?sok=${encodeURIComponent(address)}&utkoordsys=4258&treffPerSide=3&fuzzy=true`;
  const resp = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'PRA-MA/0.2' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!resp.ok) throw new Error(`Adresse-API svarte ${resp.status}`);
  const data = (await resp.json()) as AdresseApiResponse;
  return data.adresser ?? [];
}

async function resolveEiendom(
  kommunenummer: string,
  gardsnummer: number,
  bruksnummer: number,
): Promise<string | null> {
  const url =
    `${EIENDOM_API}?kommunenummer=${kommunenummer}&gardsnummer=${gardsnummer}&bruksnummer=${bruksnummer}&treffPerSide=1`;
  try {
    const resp = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'PRA-MA/0.2' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as EiendomApiResponse;
    return data.features?.[0]?.properties?.matrikkelnummertekst ?? null;
  } catch {
    return null;
  }
}

export async function lookupMatrikkel(address: string): Promise<MatrikkelLookupResult> {
  const NOT_AVAILABLE_NOTE =
    'Kartverkets åpne API returnerer bare adresse-ID og tomtedata. ' +
    'Bygningstype, registrert bruksformål (bolig/næring), areal og byggetillatelseshistorikk ' +
    'krever betalt API-avtale med Kartverket eller manuelt oppslag på seeiendom.kartverket.no.';

  try {
    const adresser = await resolveAddress(address);
    if (adresser.length === 0) {
      return {
        resolvedAddress: address,
        kommunenummer: '',
        kommunenavn: '',
        gardsnummer: 0,
        bruksnummer: 0,
        festenummer: 0,
        postnummer: '',
        poststed: '',
        matrikkelnummertekst: null,
        seeiendomUrl: '',
        publicDataNote: NOT_AVAILABLE_NOTE,
        error: 'Adressen ble ikke funnet i Kartverkets adresseregister. Sjekk stavemåte og kommunenavn.',
      };
    }

    const best = adresser[0];
    const { kommunenummer, gardsnummer, bruksnummer, festenummer } = best;

    const matrikkelnummertekst = await resolveEiendom(kommunenummer, gardsnummer, bruksnummer);

    const seeiendomUrl =
      `https://seeiendom.kartverket.no/eiendom/${kommunenummer}/${gardsnummer}/${bruksnummer}` +
      (festenummer ? `/${festenummer}` : '');

    return {
      resolvedAddress: best.adressetekst,
      kommunenummer,
      kommunenavn: best.kommunenavn,
      gardsnummer,
      bruksnummer,
      festenummer: festenummer ?? 0,
      postnummer: best.postnummer,
      poststed: best.poststed,
      matrikkelnummertekst,
      seeiendomUrl,
      publicDataNote: NOT_AVAILABLE_NOTE,
    };
  } catch (err) {
    return {
      resolvedAddress: address,
      kommunenummer: '',
      kommunenavn: '',
      gardsnummer: 0,
      bruksnummer: 0,
      festenummer: 0,
      postnummer: '',
      poststed: '',
      matrikkelnummertekst: null,
      seeiendomUrl: '',
      publicDataNote: NOT_AVAILABLE_NOTE,
      error: `Matrikkel-oppslag feilet: ${(err as Error).message}`,
    };
  }
}
