export type Language = 'fr' | 'en';
export type ThemePref = 'auto' | 'light' | 'dark';
export type TripMode = 'base' | 'roadtrip';
export type Pace = 'relaxed' | 'normal' | 'intense';
export type TravelMode = 'walk' | 'transit' | 'car';
export type LegTransport = 'walk' | 'transit' | 'car';
export type MealKind = 'breakfast' | 'lunch' | 'dinner';
export type LodgingPref = 'hotel' | 'camping' | 'any';
export type Category =
  | 'activity'
  | 'landmark'
  | 'museum'
  | 'nature'
  | 'restaurant'
  | 'cafe'
  | 'shop'
  | 'viewpoint'
  | 'other';

export interface Place {
  name: string;
  lat: number;
  lng: number;
  /** Ville / localité, utile pour les lieux visités en roadtrip. */
  city?: string;
  /** Code pays ISO (ex. "pt"), pour les jours fériés. */
  countryCode?: string;
}

export interface Leg {
  transport: LegTransport;
  minutes: number;
  km: number;
  /** true si la durée est une estimation (pas de calcul OSRM). */
  estimated: boolean;
  /** Transports en commun (Transitous) : lignes empruntées, ex. « Bus 728 · Tram 15E ». */
  lines?: string;
}

export interface Stop {
  id: string;
  name: string;
  description: string;
  lat: number;
  lng: number;
  city?: string;
  category: Category;
  /** Durée de visite en minutes. */
  durationMin: number;
  /** Pour un repas : son type. */
  meal?: MealKind;
  /** Créneau repas vide (l'IA ne remplit pas). */
  placeholder?: boolean;
  /** 1 à 4 (€ à €€€€). */
  priceLevel?: number;
  imageUrl?: string | null;
  /** Heure imposée par l'utilisateur ("HH:MM"). */
  fixedTime?: string;
  /** Trajet pour arriver à cette étape (calculé). */
  leg?: Leg;
  /** Heure d'arrivée calculée ("HH:MM"). */
  time?: string;
  /** Horaires d'ouverture OpenStreetMap (null : introuvables). */
  openingHours?: string | null;
  /** true une fois les horaires recherchés. */
  ohChecked?: boolean;
  /** Épinglée : conservée quand on régénère la journée. */
  pinned?: boolean;
  /** Note libre du voyageur. */
  note?: string;
  /** Réservation : numéro, billet, lien… (le créneau réservé va dans fixedTime). */
  booking?: string;
  /** Coût estimé par personne en euros (entrée, repas) ; 0 si gratuit. */
  cost?: number;
}

export interface DayWeather {
  /** Code météo WMO. */
  code: number;
  tMax: number;
  tMin: number;
  /** Probabilité de pluie (%). */
  rainProb: number;
  /** forecast : prévision ; normal : moyenne des 3 dernières années à la même date. */
  kind: 'forecast' | 'normal';
  fetchedAt: number;
}

export interface Holiday {
  name: string;
  localName: string;
  /** Férié seulement dans certaines régions. */
  regional: boolean;
}

export interface Day {
  id: string;
  /** "YYYY-MM-DD" si une date de début est définie. */
  date?: string;
  start?: Place;
  end?: Place;
  /** Quartiers / thème de la journée proposés par l'IA. */
  theme?: string;
  stops: Stop[];
  /** Trajet final vers l'hébergement d'arrivée. */
  endLeg?: Leg;
  /** Tracé de la journée [lat, lng]. */
  geometry?: [number, number][];
  /** Heure d'arrivée calculée à l'hébergement. */
  endTime?: string;
  generatedAt?: number;
  /** Code pays du jour (jours fériés, horaires). */
  countryCode?: string;
  weather?: DayWeather | null;
  holiday?: Holiday | null;
  /** Date de la dernière recherche météo / jour férié. */
  contextAt?: number;
  /** Mode « Aujourd'hui » : la suite de la journée reprend à cette étape, pas avant cette heure. */
  resume?: { stopId: string; time: string };
}

export interface MealOption {
  enabled: boolean;
  time: string;
}

export interface TripOptions {
  meals: Record<MealKind, MealOption>;
  aiFillsMeals: boolean;
  priceLevels: number[];
  dayStart: string;
  dayEnd: string;
  pace: Pace;
  transport: TravelMode;
  interests: string[];
  maxDriveHours: number;
  lodgingPref: LodgingPref;
}

export interface Trip {
  id: string;
  name: string;
  mode: TripMode;
  /** Ville principale (mode point fixe). */
  city?: string;
  cityBounds?: [number, number, number, number];
  /** Hébergement fixe (mode point fixe). */
  lodging?: Place;
  startDate?: string;
  days: Day[];
  options: TripOptions;
  createdAt: number;
  updatedAt: number;
}

export type ExtraProviderId = 'groq' | 'cerebras' | 'mistral' | 'openrouter';

export interface ProviderSettings {
  apiKey: string;
  model: string;
}

export interface Settings {
  language: Language;
  theme: ThemePref;
  apiKey: string;
  model: string;
  fallbackModel: string;
  /** Fournisseurs de secours, essayés dans l'ordre après Gemini (s'ils ont une clé). */
  providers: Record<ExtraProviderId, ProviderSettings>;
  defaults: TripOptions;
}

/** Lieux visités, classés par ville. */
export type VisitedPlaces = Record<string, string[]>;

export interface SearchResult {
  id: string;
  name: string;
  displayName: string;
  lat: number;
  lng: number;
  city?: string;
  countryCode?: string;
  bounds?: [number, number, number, number];
}
