/**
 * AMOH — Antarctic Scientific Passport Data Model & Seed Profile
 * World Oceans Living Observatory — Master Override Specification
 */

export interface Stamp {
  id: string;
  stationName: string;
  country: string;
  flag: string;
  lat: number;
  lng: number;
  stampedAt: string;
  officer: string;
  color: string;
  code: string;
  category: 'PLACE' | 'FIELD' | 'EXPEDITION' | 'OCEAN' | 'ICE' | 'WILDLIFE';
  verified: boolean;
  notes: string;
}

export interface ObservationItem {
  id: string;
  timestamp: string;
  category: 'biodiversity' | 'oceanography' | 'cryosphere' | 'maritime' | 'atmospheric';
  categoryLabel: string;
  title: string;
  description: string;
  lat: number;
  lng: number;
  sensor?: string;
  value?: string;
  qcStatus: 'verified' | 'provisional' | 'flagged';
  photos?: string[];
  evidenceId: string;
  method: string;
  accuracy: string;
}

export interface Expedition {
  id: string;
  code: string;
  vessel: string;
  chiefScientist: string;
  startDate: string;
  endDate: string;
  ports: string[];
  trackSummary: string;
  samplesCount: number;
  status: 'completed' | 'in_progress' | 'scheduled';
  description: string;
}

export interface DatasetEntry {
  id: string;
  doi: string;
  title: string;
  format: string;
  size: string;
  license: string;
  downloads: number;
  publishedDate: string;
}

export interface GrantReward {
  id: string;
  title: string;
  sponsor: string;
  amount: string;
  currency: 'USD' | 'WLD' | 'EUR';
  status: 'awarded' | 'disbursed' | 'under_review';
  purpose: string;
  disbursedDate?: string;
  isFundedReward?: boolean;
}

export interface PassportProfile {
  displayName: string;
  publicName: string;
  monogram: string;
  passportType: string;
  credentialId: string;
  credentialTypeLabel: string;
  status: 'DRAFT' | 'PROTOTYPE' | 'ACTIVE';
  role: string;
  specialization: string;
  region: string;
  expedition: string;
  issuedDate: string;
  validityNote: string;
  disclaimerEs: string;
  disclaimerEn: string;
  signatureStatus: string;
  hasPhoto: boolean;
  institution: string;
  institutionVerified: boolean;
  orcid: string;
  discipline: string;
  worldIdStatus: 'NOT_CONNECTED' | 'VERIFIED';
  worldIdVerified: boolean;
  smartCardStatus: 'EMULATED_NFC_ISO7816' | 'NOT_ISSUED';
  amohXp: number;
  nextMilestoneXp: number;
  stats: {
    observations: number;
    locations: number;
    stamps: number;
    expeditions: number;
    datasets: number;
    publications: number;
  };
}

export const INITIAL_PASSPORT_PROFILE: PassportProfile = {
  displayName: 'Juan Sebastian Huertas Olea',
  publicName: 'JUAN SEBASTIAN HUERTAS OLEA',
  monogram: 'JSHO',
  passportType: 'AMOH Scientific Passport',
  credentialId: 'AMOH-ASP-2026-08842',
  credentialTypeLabel: 'DEMO CREDENTIAL ID',
  status: 'PROTOTYPE',
  role: 'Scientific Observer',
  specialization: 'Polar Oceanographer & Systems Architect',
  region: 'Península Antártica',
  expedition: '2026–2027',
  issuedDate: '15 Ene 2026',
  validityNote: 'Prototipo de pasaporte científico. Sin validez migratoria.',
  disclaimerEs: 'Prototipo de pasaporte científico. No es un documento de viaje.',
  disclaimerEn: 'Scientific passport prototype. Not a travel document.',
  signatureStatus: 'Firma no agregada',
  hasPhoto: false,
  institution: 'AMOH Living Core / CCAMLR Scientific Observer Network',
  institutionVerified: false,
  // Pendiente de vinculación real: el titular ingresa su propio ORCID en el panel
  // de vinculación (World ID ↔ ORCID ↔ NFC). Vacío en vez de un valor inválido fijo.
  orcid: '',
  discipline: 'Oceanografía Física Austral & Sensores Polares',
  worldIdStatus: 'NOT_CONNECTED',
  worldIdVerified: false,
  smartCardStatus: 'EMULATED_NFC_ISO7816',
  amohXp: 720,
  nextMilestoneXp: 750,
  stats: {
    observations: 142,
    locations: 6,
    stamps: 6,
    expeditions: 2,
    datasets: 3,
    publications: 2,
  },
};

export const INITIAL_STAMPS: Stamp[] = [
  {
    id: 'st-ohiggins',
    stationName: "Base General Bernardo O'Higgins",
    country: 'Chile',
    flag: '🇨🇱',
    lat: -63.32,
    lng: -57.90,
    stampedAt: '2025-12-18T14:30:00Z',
    officer: 'Cap. M. Silva (Comandante Base)',
    color: '#214b63',
    code: 'BGBO-CL-25',
    category: 'PLACE',
    verified: true,
    notes: 'Atraco R/V Betanzos. Muestreo CTD Caleta Covadonga.'
  },
  {
    id: 'st-frei',
    stationName: 'Base Pdte. Eduardo Frei Montalva',
    country: 'Chile',
    flag: '🇨🇱',
    lat: -62.19,
    lng: -58.98,
    stampedAt: '2026-01-04T10:15:00Z',
    officer: 'Dr. C. Valenzuela (Jefe Científico INACH)',
    color: '#315f78',
    code: 'BPEF-KG-26',
    category: 'EXPEDITION',
    verified: true,
    notes: 'Bahía Fildes. Calibración de sensor de turbidez y boya acústica.'
  },
  {
    id: 'st-palmer',
    stationName: 'Palmer Research Station',
    country: 'United States',
    flag: '🇺🇸',
    lat: -64.77,
    lng: -64.05,
    stampedAt: '2026-01-22T16:45:00Z',
    officer: 'Dr. Sarah Jenkins (USAP Station Manager)',
    color: '#2b5066',
    code: 'PLMR-AN-26',
    category: 'OCEAN',
    verified: true,
    notes: 'Anvers Island. Sincronización LTER macrozooplancton y salinidad.'
  },
  {
    id: 'st-rothera',
    stationName: 'Rothera Research Station',
    country: 'United Kingdom',
    flag: '🇬🇧',
    lat: -67.57,
    lng: -68.12,
    stampedAt: '2026-02-09T11:20:00Z',
    officer: 'Lt. Edward Cole (BAS Station Lead)',
    color: '#4a3854',
    code: 'ROTH-AD-26',
    category: 'ICE',
    verified: true,
    notes: 'Adelaide Island. Descarga de telemetría de planeador submarino Webb Slocum.'
  },
  {
    id: 'st-vernadsky',
    stationName: 'Akademik Vernadsky Station',
    country: 'Ukraine',
    flag: '🇺🇦',
    lat: -65.25,
    lng: -64.26,
    stampedAt: '2026-02-28T09:00:00Z',
    officer: 'Dr. Y. Polishchuk (National Antarctic Center)',
    color: '#557d91',
    code: 'VERN-GL-26',
    category: 'FIELD',
    verified: true,
    notes: 'Galindez Island. Medición ozono columna y magnetometría polar.'
  },
  {
    id: 'st-prat',
    stationName: 'Base Naval Capitán Arturo Prat',
    country: 'Chile',
    flag: '🇨🇱',
    lat: -62.48,
    lng: -59.66,
    stampedAt: '2026-03-12T13:40:00Z',
    officer: 'Tte. 1° G. Morales (Oficial de Operaciones)',
    color: '#244d5c',
    code: 'BNAP-GI-26',
    category: 'WILDLIFE',
    verified: true,
    notes: 'Greenwich Island. Inspección boya oceanográfica SO-AMOH-04.'
  },
];

export const INITIAL_OBSERVATIONS: ObservationItem[] = [
  {
    id: 'obs-001',
    timestamp: '2026-03-17T08:32:00Z',
    category: 'oceanography',
    categoryLabel: 'Oceanografía Física',
    title: 'Anomalía Térmica Profunda — Cuenca Bransfield',
    description: 'Perfilador CTD SBE-19plus registró intrusión de Agua Circumpolar Profunda Modificada (+1.8°C a 420m).',
    lat: -62.85,
    lng: -58.42,
    sensor: 'CTD SBE 19plus V2',
    value: '+1.82 °C / 34.62 PSU',
    qcStatus: 'verified',
    evidenceId: 'EVD-AMOH-2026-001',
    method: 'Lance oceanográfico vertical',
    accuracy: '±0.002 °C'
  },
  {
    id: 'obs-002',
    timestamp: '2026-03-16T15:10:00Z',
    category: 'biodiversity',
    categoryLabel: 'Biodiversidad Marina',
    title: 'Agregación Masiva de Meganyctiphanes & Euphausia superba',
    description: 'Ecosonda Simrad EK80 detectó manto denso de krill antártico entre 40m y 90m de profundidad. Cobertura acústica ~12 km².',
    lat: -64.12,
    lng: -61.95,
    sensor: 'Simrad EK80 (38/120/200 kHz)',
    value: 'NASC 4,820 m²/nmi²',
    qcStatus: 'verified',
    evidenceId: 'EVD-AMOH-2026-002',
    method: 'Acústica cuantitativa de biomasa',
    accuracy: 'Calibración esfera tungsteno'
  },
  {
    id: 'obs-003',
    timestamp: '2026-03-15T19:45:00Z',
    category: 'cryosphere',
    categoryLabel: 'Criósfera & Hielo',
    title: 'Desprendimiento Glaciar — Bahía Paraíso',
    description: 'Monitoreo óptico satelital y dron DJI Matrice 300 RTK registró retroceso de frente terminal con oleaje de 1.4m.',
    lat: -64.83,
    lng: -62.88,
    sensor: 'DJI Zenmuse H20T + Sentinel-2C',
    value: 'Área desprendida ~0.45 km²',
    qcStatus: 'verified',
    evidenceId: 'EVD-AMOH-2026-003',
    method: 'Fotogrametría aérea RTK',
    accuracy: '±2.5 cm horizontal'
  },
  {
    id: 'obs-004',
    timestamp: '2026-03-14T11:20:00Z',
    category: 'maritime',
    categoryLabel: 'Tráfico & Buques AIS',
    title: 'Verificación AIS — Buque Factoría Krill',
    description: 'Inspección visual y telemetría AIS concordante con autorización CCAMLR en subárea 48.1.',
    lat: -63.50,
    lng: -59.80,
    sensor: 'Furuno FA-170 AIS + Radar ARPA',
    value: 'MMSI 257089000 (Compliant)',
    qcStatus: 'verified',
    evidenceId: 'EVD-AMOH-2026-004',
    method: 'Monitoreo radial y radioenlace AIS',
    accuracy: 'Coordenadas WGS84 GPS'
  },
  {
    id: 'obs-005',
    timestamp: '2026-03-12T04:15:00Z',
    category: 'atmospheric',
    categoryLabel: 'Atmósfera & Clima',
    title: 'Evento de Viento Catabático Severo',
    description: 'Rachas sostenidas de 68 nudos en Canal Lemaire. Caída barométrica repentina de 9.4 hPa en 3 horas.',
    lat: -65.07,
    lng: -64.00,
    sensor: 'Vaisala WXT536 Weather Transmitter',
    value: '68.4 kts / 968.2 hPa',
    qcStatus: 'verified',
    evidenceId: 'EVD-AMOH-2026-005',
    method: 'Estación micrometeorológica de mástil',
    accuracy: '±0.3 hPa / ±3% vel'
  }
];

export const INITIAL_EXPEDITIONS: Expedition[] = [
  {
    id: 'exp-2026-1',
    code: 'AMOH-SUR-XXVI',
    vessel: 'BIO Hespérides (A-33)',
    chiefScientist: 'Dr. Juan Sebastian Huertas Olea',
    startDate: '2026-01-10',
    endDate: '2026-02-15',
    ports: ['Punta Arenas', 'Ushuaia', 'Base Frei'],
    trackSummary: 'Paso Drake, Islas Shetland del Sur, Estrecho de Bransfield.',
    samplesCount: 68,
    status: 'completed',
    description: 'Campaña oceanográfica multidisciplinar orientada a la medición de flujos de calor y telemetría de krill en el Estrecho de Bransfield.'
  },
  {
    id: 'exp-2026-2',
    code: 'OSIRIS-POLAR-26',
    vessel: 'R/V Laurence M. Gould',
    chiefScientist: 'Dra. Elena Vasquez',
    startDate: '2026-02-18',
    endDate: '2026-03-24',
    ports: ['Punta Arenas', 'Palmer Station', 'Rothera'],
    trackSummary: 'Costa Occidental de la Península Antártica hasta Bahía Margarita.',
    samplesCount: 54,
    status: 'in_progress',
    description: 'Despliegue de planeadores submarinos y fondeo de boyas oceanográficas a lo largo del gradiente latitudinal de la Península.'
  },
  {
    id: 'PB124-OLEA-2026',
    code: 'PB124-OLEA-2026',
    vessel: 'Pacific World',
    chiefScientist: 'OLEA research administration — Juan Sebastian Huertas Olea',
    startDate: '2026-08-20',
    endDate: '2026-12-07',
    ports: ['Official Peace Boat 124th Global Voyage itinerary reference'],
    trackSummary: 'OFFICIAL_ITINERARY_REFERENCE only. Device GNSS observation positions are stored separately and are never inferred from the published route.',
    samplesCount: 0,
    status: 'in_progress',
    description: 'Real-vessel methodological pilot for offline-first field capture, provenance and method review. Primary field contributor: Meri Joyce. No NMEA, internal AIS, bridge telemetry, ship laboratory, permanent hardware or route modification is required. Passport participation records are issued only from real method-reviewed PB124 evidence.'
  }
];

export const INITIAL_DATASETS: DatasetEntry[] = [
  {
    id: 'ds-01',
    doi: '10.5281/zenodo.10884210',
    title: 'AMOH Southern Ocean High-Resolution CTD Casts & Hydrography (2025-2026)',
    format: 'NetCDF / CF-1.8',
    size: '1.42 GB',
    license: 'CC-BY-4.0 Open Data',
    downloads: 384,
    publishedDate: '2026-02-28'
  },
  {
    id: 'ds-02',
    doi: '10.5281/zenodo.10884211',
    title: 'Antarctic Peninsula Calibrated Multi-frequency Acoustic Backscatter (Krill Biomass)',
    format: 'Parquet / CSV',
    size: '840 MB',
    license: 'CC-BY-4.0 Open Data',
    downloads: 215,
    publishedDate: '2026-03-05'
  },
  {
    id: 'ds-03',
    doi: '10.5281/zenodo.10884212',
    title: 'Thermal Infrared UAV Aerial Surveys of Glacial Calving Fronts in Paradise Bay',
    format: 'GeoTIFF / COG',
    size: '4.8 GB',
    license: 'CC-BY-4.0 Open Data',
    downloads: 162,
    publishedDate: '2026-03-14'
  }
];

export const INITIAL_GRANTS: GrantReward[] = [
  {
    id: 'gr-01',
    title: 'SCAR Southern Ocean Open Science Grant',
    sponsor: 'Scientific Committee on Antarctic Research (SCAR)',
    amount: '25,000',
    currency: 'USD',
    status: 'awarded',
    purpose: 'Desarrollo de red de sensores de bajo costo para monitoreo de salinidad polar.',
    disbursedDate: '2026-01-20',
    isFundedReward: true
  },
  {
    id: 'gr-02',
    title: 'CCAMLR Data Stewardship Fund',
    sponsor: 'Commission for the Conservation of Antarctic Marine Living Resources',
    amount: '18,500',
    currency: 'USD',
    status: 'under_review',
    purpose: 'Cálculo algorítmico de esfuerzo pesquero y huella de arrastre pelágico en Subárea 48.1.',
    isFundedReward: true
  },
  {
    id: 'gr-03',
    title: 'World Scientific Ocean Fellowship (Opcional)',
    sponsor: 'World Protocol Community Data Grant',
    amount: '1,500',
    currency: 'WLD',
    status: 'disbursed',
    purpose: 'Recompensa por verificación opcional de persona humana y telemetría marina descentralizada.',
    disbursedDate: '2026-02-01',
    isFundedReward: true
  }
];

export const INITIAL_ACHIEVEMENTS = [
  {
    id: 'ach-01',
    title: 'Cruce del Cabo de Hornos y Paso Drake',
    category: 'Navegación Polar',
    icon: '🌊',
    date: '2026-01-12',
    description: 'Navegó a través del Pasaje de Drake con olas superiores a 8 metros manteniendo registros continuos de estación meteorológica.'
  },
  {
    id: 'ach-02',
    title: "Bajo el Círculo Polar Antártico (66°33'S)",
    category: 'Exploración Extrema',
    icon: '🧭',
    date: '2026-02-08',
    description: 'Cruzó el Círculo Polar Antártico en Bahía Margarita para el despliegue de boyas oceanográficas autónomas.'
  },
  {
    id: 'ach-03',
    title: 'Centinela del Tratado Antártico',
    category: 'Gobernanza',
    icon: '🛡️',
    date: '2026-02-24',
    description: 'Completó 50 reportes de observación con cero infracciones y verificación conforme al Artículo VII del Tratado.'
  },
  {
    id: 'ach-04',
    title: 'Maestro de Telemetría Biológica',
    category: 'Biología Marina',
    icon: '🐋',
    date: '2026-03-01',
    description: 'Registró más de 25 pings de hidrofonía cetácea con geo-posicionamiento milimétrico.'
  }
];
