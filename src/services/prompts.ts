import type { Category, Day, Language, MealKind, Place, Stop, Trip, TripOptions } from '../types';
import { isValidCoord, samePlace } from '../lib/geo';
import { weekdayName } from '../lib/time';
import { weatherPromptLine } from './weather';
import { holidayPromptLine } from './holidays';

export const CATEGORIES: Category[] = [
  'activity',
  'landmark',
  'museum',
  'nature',
  'restaurant',
  'cafe',
  'shop',
  'viewpoint',
  'other',
];

const stopProperties = {
  name: { type: 'string', description: 'Official name of the place.' },
  description: { type: 'string', description: 'One or two sentences: why it is worth it, practical tip.' },
  lat: { type: 'number' },
  lng: { type: 'number' },
  city: { type: 'string', description: 'City or town where the place is located.' },
  category: { type: 'string', enum: CATEGORIES },
  durationMin: { type: 'integer', description: 'Recommended visit duration in minutes.' },
  time: { type: 'string', description: 'Suggested arrival time, 24h format HH:MM.' },
  meal: { type: 'string', enum: ['none', 'breakfast', 'lunch', 'dinner'] },
  priceLevel: { type: 'integer', description: 'For restaurants/cafés: 1 (€) to 4 (€€€€). 0 otherwise.' },
  cost: { type: 'number', description: 'Estimated cost per person in euros: entry ticket, activity or average meal. 0 if free.' },
} as const;

const stopSchema = {
  type: 'object',
  properties: stopProperties,
  required: ['name', 'description', 'lat', 'lng', 'city', 'category', 'durationMin', 'time', 'meal', 'priceLevel', 'cost'],
};

export const daySchema = {
  type: 'object',
  properties: {
    theme: { type: 'string', description: 'Short title of the day: neighbourhoods or route covered.' },
    suggestedEnd: {
      type: 'object',
      description: 'Only when the overnight stop is not provided: proposed lodging for the night.',
      properties: {
        name: { type: 'string' },
        lat: { type: 'number' },
        lng: { type: 'number' },
        city: { type: 'string' },
      },
      required: ['name', 'lat', 'lng', 'city'],
    },
    stops: { type: 'array', items: stopSchema },
  },
  required: ['theme', 'stops'],
};

export const singleStopSchema = stopSchema;

const LANGUAGE_NAME: Record<Language, string> = { fr: 'French', en: 'English' };
const PACE_COUNT = { relaxed: '3 to 4', normal: '5 to 6', intense: '7 to 9' } as const;
const TRANSPORT_TEXT = {
  walk: 'on foot (keep stops within comfortable walking distance)',
  transit: 'on foot and public transport',
  car: 'by car',
} as const;
const MEAL_NAME: Record<MealKind, string> = { breakfast: 'breakfast', lunch: 'lunch', dinner: 'dinner' };

const INTEREST_TEXT: Record<string, string> = {
  museums: 'museums',
  history: 'history and heritage',
  architecture: 'architecture',
  nature: 'nature and parks',
  viewpoints: 'panoramic viewpoints',
  food: 'local food and specialities',
  markets: 'markets',
  shopping: 'shopping',
  art: 'street art and contemporary art',
  nightlife: 'nightlife and bars',
  kids: 'family-friendly activities',
  beaches: 'beaches',
  hiking: 'short hikes',
  offbeat: 'offbeat, lesser-known spots',
};
export const interestText = (list: string[]) => list.map((i) => INTEREST_TEXT[i] ?? i).join(', ');

export const priceText = (levels: number[]) =>
  levels.length ? levels.map((l) => '€'.repeat(l)).join(' or ') : 'any price';

function mealInstructions(o: TripOptions): string {
  const enabled = (Object.keys(o.meals) as MealKind[]).filter((m) => o.meals[m].enabled);
  if (!enabled.length) return 'Do not include any meal stop.';
  if (!o.aiFillsMeals) {
    return `Do NOT include any restaurant or café for meals: the traveller will choose them. Leave free time around ${enabled
      .map((m) => `${MEAL_NAME[m]} (${o.meals[m].time})`)
      .join(', ')} and set "meal" to "none" for every stop.`;
  }
  return `Include exactly one restaurant stop for each of these meals, at the given time: ${enabled
    .map((m) => `${MEAL_NAME[m]} around ${o.meals[m].time}`)
    .join(', ')}. Set "meal" accordingly ("none" for all other stops). Restaurants must match this price range: ${priceText(
    o.priceLevels,
  )}, and set priceLevel. Prefer well-rated places close to the previous and next stops. No other meal stops.`;
}

const placeText = (p: Place) => `"${p.name}" (lat ${p.lat.toFixed(5)}, lng ${p.lng.toFixed(5)})`;

export interface DayPromptInput {
  trip: Trip;
  dayIndex: number;
  language: Language;
  /** Lieux à exclure (déjà visités + déjà prévus les autres jours). */
  exclude: string[];
  /** Consigne libre du voyageur pour cette journée (« plus de nature »…). */
  instructions?: string;
}

/** Au-delà, la liste d'exclusions allonge trop le prompt : on garde les plus récents. */
const MAX_EXCLUDE = 80;

/** Description d'une journée : date, départ / arrivée, météo, jour férié. */
function dayLines(trip: Trip, dayIndex: number): string[] {
  const day = trip.days[dayIndex];
  const o = trip.options;
  const weekday = weekdayName(day.date, 'en');
  const loop = trip.mode === 'base' || (!!day.start && !!day.end && samePlace(day.start, day.end));
  const lines: string[] = [];
  lines.push(`Day ${dayIndex + 1}${weekday ? ` (${weekday} ${day.date})` : ''}:`);
  if (loop) {
    const area = trip.mode === 'base' ? day.start?.city ?? trip.city : day.start?.city ?? day.start?.name;
    lines.push(
      `- LOOP in and around ${area ?? 'the area'}, starting and ending at ${day.start ? placeText(day.start) : 'the city centre'}.`,
    );
  } else {
    lines.push(
      `- ROAD TRIP day by car from ${day.start ? placeText(day.start) : 'an unset start'}.`,
      day.end
        ? `- Overnight stop: ${placeText(day.end)}.`
        : `- The overnight stop is NOT decided: propose one in "suggestedEnd" (${
            o.lodgingPref === 'camping' ? 'a campsite' : o.lodgingPref === 'hotel' ? 'a hotel' : 'a hotel or campsite'
          }), in a town that keeps total driving under ${o.maxDriveHours} hours.`,
    );
  }
  const kept = day.stops.filter((st) => st.pinned && !st.placeholder);
  if (kept.length) {
    lines.push(
      `- ALREADY CHOSEN by the traveller, kept as they are (do NOT include them in "stops"; plan the other stops around them, they count toward the number of visits${
        kept.some((st) => st.meal) ? ', and the meals they cover need no other restaurant' : ''
      }): ${kept
        .map((st) => `${placeText(st)}${st.meal ? ` [${st.meal}]` : ''}${st.time ? ` at ${st.time}` : ''} for ${st.durationMin} min`)
        .join('; ')}.`,
    );
  }
  const holiday = holidayPromptLine(day.holiday);
  if (holiday) lines.push(`- ${holiday}`);
  const weather = weatherPromptLine(day.weather);
  if (weather) lines.push(`- ${weather}`);
  return lines;
}

/** Règles communes à toutes les journées d'une même demande. */
function ruleLines(trip: Trip, indices: number[], language: Language, exclude: string[]): string[] {
  const o = trip.options;
  const days = indices.map((i) => trip.days[i]);
  const anyLoop = days.some((d) => trip.mode === 'base' || (!!d.start && !!d.end && samePlace(d.start, d.end)));
  const anyRoad = days.some((d) => !(trip.mode === 'base' || (!!d.start && !!d.end && samePlace(d.start, d.end))));
  const dated = days.some((d) => d.date);
  const weekdays = indices.length === 1 && days[0].date ? weekdayName(days[0].date, 'en') : 'its day';
  const lines: string[] = ['Rules:'];
  if (anyLoop)
    lines.push(
      `- LOOP days: organise the day neighbourhood by neighbourhood: one or two neighbouring districts, each stop close to the previous one, never zig-zag across the city, and come back naturally towards the lodging at the end.`,
    );
  if (anyRoad)
    lines.push(
      `- ROAD TRIP days: place the stops ALONG the route between start and end, in driving order, without big detours. Total driving time must stay under ${o.maxDriveHours} hours.`,
    );
  if (indices.length > 1) lines.push(`- Each day covers DIFFERENT neighbourhoods or places: never repeat a place across days.`);
  const others = trip.days
    .filter((d, i) => !indices.includes(i) && d.theme)
    .map((d) => d.theme)
    .join('; ');
  if (others) lines.push(`- Other days of this trip already cover: ${others}. Choose DIFFERENT neighbourhoods.`);
  lines.push(
    `- Each day runs from ${o.dayStart} to ${o.dayEnd}. Pace: ${o.pace}, so ${PACE_COUNT[o.pace]} visits or activities per day (not counting meals). The traveller moves ${TRANSPORT_TEXT[trip.mode === 'roadtrip' ? 'car' : o.transport]}.`,
  );
  if (o.interests.length) lines.push(`- Favour these interests: ${interestText(o.interests)}.`);
  lines.push(`- ${mealInstructions(o)}`);
  lines.push(
    dated
      ? `- OPENING HOURS: every stop must be open on ${weekdays} at its planned arrival time and for the whole visit (many museums close on Mondays or Tuesdays, markets run on specific days, churches close at lunchtime, public holidays close many places). Never schedule a visit after closing time; reorder or replace instead.`
      : `- OPENING HOURS: the date is unknown, so prefer places open every day, and schedule every visit within usual opening hours.`,
  );
  lines.push(
    `- Do NOT include the start or end lodging in "stops". Accurate real-world coordinates, realistic visit durations, times in chronological order.`,
  );
  if (exclude.length) {
    lines.push(`- STRICT: never include any of these places (already visited or already planned): ${exclude.slice(-MAX_EXCLUDE).join('; ')}.`);
  }
  lines.push(`- Write "theme" and every "description" in ${LANGUAGE_NAME[language]}. Keep place names as they are known locally.`);
  return lines;
}

export function buildDayPrompt({ trip, dayIndex, language, exclude, instructions }: DayPromptInput): string {
  const wish = instructions?.trim().slice(0, 300);
  return [
    `You are an expert local travel planner. Plan day ${dayIndex + 1} of ${trip.days.length} of a trip.`,
    ...dayLines(trip, dayIndex),
    ...ruleLines(trip, [dayIndex], language, exclude),
    ...(wish ? [`TRAVELLER'S REQUEST for this day (follow it as long as it respects the rules above): "${wish.replace(/"/g, "'")}"`] : []),
  ].join('\n');
}

export const daysSchema = {
  type: 'object',
  properties: {
    days: {
      type: 'array',
      items: {
        type: 'object',
        properties: { day: { type: 'integer', description: 'Day number as given in the request.' }, ...daySchema.properties },
        required: ['day', 'theme', 'stops'],
      },
    },
  },
  required: ['days'],
};

/** Plusieurs journées en un seul appel (économise le quota gratuit). */
export function buildDaysPrompt(trip: Trip, indices: number[], language: Language, exclude: string[]): string {
  if (indices.length === 1) return buildDayPrompt({ trip, dayIndex: indices[0], language, exclude });
  return [
    `You are an expert local travel planner. Plan ${indices.length} days of a ${trip.days.length}-day trip: days ${indices
      .map((i) => i + 1)
      .join(', ')}. Return one entry per day in "days", with its "day" number.`,
    ...indices.flatMap((i) => dayLines(trip, i)),
    ...ruleLines(trip, indices, language, exclude),
  ].join('\n');
}

/** Peut-on générer ce jour avec d'autres ? (son départ et son arrivée sont connus) */
export function isBatchable(trip: Trip, index: number): boolean {
  const d = trip.days[index];
  return trip.mode === 'base' || (!!d.start && !!d.end);
}

/** Découpe les jours à générer en lots de `size` jours consécutifs générables ensemble. */
export function planBatches(trip: Trip, size = 3, firstAlone = true): number[][] {
  const batches: number[][] = [];
  let cur: number[] = [];
  trip.days.forEach((_, i) => {
    // Le premier jour seul : il s'affiche vite pendant que la suite se prépare.
    if (i === 0 && firstAlone && trip.days.length > 1) {
      batches.push([0]);
      return;
    }
    if (!isBatchable(trip, i)) {
      if (cur.length) batches.push(cur);
      batches.push([i]);
      cur = [];
      return;
    }
    cur.push(i);
    if (cur.length === size) {
      batches.push(cur);
      cur = [];
    }
  });
  if (cur.length) batches.push(cur);
  return batches;
}

export function buildAlternativePrompt(trip: Trip, day: Day, stop: Stop, language: Language, exclude: string[]): string {
  const idx = day.stops.findIndex((s) => s.id === stop.id);
  const prev = idx > 0 ? day.stops[idx - 1] : day.start;
  const next = idx < day.stops.length - 1 ? day.stops[idx + 1] : day.end;
  const o = trip.options;
  const isMeal = !!stop.meal;
  return [
    `Suggest ONE alternative stop to replace "${stop.name}" (${stop.category}) planned around ${stop.time ?? 'the same time'}${
      stop.city ? ` in ${stop.city}` : trip.city ? ` in ${trip.city}` : ''
    }.`,
    prev ? `Previous point: ${placeText(prev)}.` : '',
    next ? `Next point: ${placeText(next)}.` : '',
    `It must be geographically close to these points so the route stays logical.`,
    day.date
      ? `It must be open on ${weekdayName(day.date, 'en')} ${day.date} from ${stop.time ?? 'the planned time'} for about ${stop.durationMin} minutes.`
      : `It must be open around ${stop.time ?? 'the planned time'} on most days.`,
    isMeal
      ? `It must be a restaurant suitable for ${MEAL_NAME[stop.meal!]}, price range ${priceText(o.priceLevels)}; set meal to "${stop.meal}" and priceLevel.`
      : `It should be of a similar kind or match these interests: ${interestText(o.interests) || 'general sightseeing'}. Set meal to "none".`,
    `STRICT: never suggest any of these places: ${exclude.join('; ') || 'none'}.`,
    `Write the description in ${LANGUAGE_NAME[language]}.`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildMealPrompt(trip: Trip, near: { lat: number; lng: number }, meal: MealKind, language: Language, exclude: string[], city?: string): string {
  return [
    `Suggest ONE restaurant for ${MEAL_NAME[meal]} near lat ${near.lat.toFixed(5)}, lng ${near.lng.toFixed(5)}${city ? ` (${city})` : ''}.`,
    `Price range: ${priceText(trip.options.priceLevels)}. Prefer a well-rated, characteristic local place within a short distance.`,
    `Set meal to "${meal}", category to "${meal === 'breakfast' ? 'cafe' : 'restaurant'}" and priceLevel.`,
    exclude.length ? `Never suggest: ${exclude.join('; ')}.` : '',
    `Write the description in ${LANGUAGE_NAME[language]}.`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildPlaceDetailsPrompt(placeName: string, city: string, language: Language): string {
  return `Give details for the real place "${placeName}" in ${city}: accurate coordinates, category, a realistic visit duration, and a short description in ${LANGUAGE_NAME[language]}. Set meal to "none" unless it is a restaurant, and time to "12:00".`;
}

/** Valide et normalise une étape renvoyée par l'IA. Renvoie null si inutilisable. */
export function sanitizeStop(raw: unknown, makeId: () => string): Stop | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const lat = Number(r.lat);
  const lng = Number(r.lng);
  if (typeof r.name !== 'string' || !r.name.trim() || !isValidCoord({ lat, lng })) return null;
  const category = CATEGORIES.includes(r.category as Category) ? (r.category as Category) : 'other';
  const meal = ['breakfast', 'lunch', 'dinner'].includes(r.meal as string) ? (r.meal as MealKind) : undefined;
  const duration = Number(r.durationMin);
  const price = Number(r.priceLevel);
  const cost = Number(r.cost);
  return {
    id: makeId(),
    name: r.name.trim(),
    description: typeof r.description === 'string' ? r.description.trim() : '',
    lat,
    lng,
    city: typeof r.city === 'string' && r.city.trim() ? r.city.trim() : undefined,
    category: meal && category !== 'cafe' ? 'restaurant' : category,
    durationMin: Number.isFinite(duration) && duration > 0 ? Math.min(Math.round(duration), 480) : meal ? 75 : 60,
    meal,
    priceLevel: price >= 1 && price <= 4 ? Math.round(price) : undefined,
    cost: Number.isFinite(cost) && cost >= 0 && cost < 2000 ? Math.round(cost) : undefined,
    time: typeof r.time === 'string' ? r.time : undefined,
  };
}

export interface ParsedDay {
  theme: string;
  stops: Stop[];
  suggestedEnd?: Place;
}

export function parseDayResponse(text: string, makeId: () => string): ParsedDay {
  const data = JSON.parse(text) as Record<string, unknown>;
  const rawStops = Array.isArray(data.stops) ? data.stops : [];
  const stops = rawStops.map((s) => sanitizeStop(s, makeId)).filter((s): s is Stop => !!s);
  if (!stops.length) throw new Error(`aucune étape exploitable (${rawStops.length} reçue(s))`);
  const se = data.suggestedEnd as Record<string, unknown> | undefined;
  const suggestedEnd =
    se && typeof se.name === 'string' && isValidCoord({ lat: Number(se.lat), lng: Number(se.lng) })
      ? { name: se.name, lat: Number(se.lat), lng: Number(se.lng), city: typeof se.city === 'string' ? se.city : undefined }
      : undefined;
  return { theme: typeof data.theme === 'string' ? data.theme : '', stops, suggestedEnd };
}

/** Réponse multi-jours : indexée par numéro de jour (1 = premier jour du voyage). */
export function parseDaysResponse(text: string, indices: number[], makeId: () => string): Map<number, ParsedDay> {
  const data = JSON.parse(text) as Record<string, unknown>;
  const list = Array.isArray(data.days) ? data.days : Array.isArray(data) ? data : [];
  const out = new Map<number, ParsedDay>();
  list.forEach((raw, pos) => {
    if (!raw || typeof raw !== 'object') return;
    const n = Number((raw as Record<string, unknown>).day);
    const index = indices.includes(n - 1) ? n - 1 : indices[pos];
    if (index === undefined || out.has(index)) return;
    try {
      out.set(index, parseDayResponse(JSON.stringify(raw), makeId));
    } catch {
      /* journée inutilisable : elle sera générée seule */
    }
  });
  if (!out.size) throw new Error(`aucune journée exploitable (${list.length} reçue(s))`);
  return out;
}

export interface PartialDay {
  theme?: string;
  stops: Record<string, unknown>[];
}

/**
 * Lit une réponse JSON incomplète (en cours de réception) : renvoie les étapes déjà complètes,
 * journée par journée (ordre de la réponse), pour les afficher sans attendre la fin.
 */
export function parsePartial(text: string): PartialDay[] {
  const days: PartialDay[] = [];
  const cur = () => {
    if (!days.length) days.push({ stops: [] });
    return days[days.length - 1];
  };
  const stack: { kind: '{' | '['; key?: string; start: number }[] = [];
  let key: string | undefined;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      if (j >= text.length) break; // chaîne pas encore terminée
      let value: string;
      try {
        value = JSON.parse(text.slice(i, j + 1));
      } catch {
        value = '';
      }
      let k = j + 1;
      while (k < text.length && /\s/.test(text[k])) k++;
      if (text[k] === ':') key = value;
      else if (key === 'theme') {
        const parent = stack[stack.length - 2];
        if (!parent || parent.key === 'days') cur().theme = value;
      }
      i = j;
      continue;
    }
    if (c === '{' || c === '[') {
      const parent = stack[stack.length - 1];
      const entryKey = parent?.kind === '[' ? undefined : key;
      if (c === '{' && parent?.kind === '[' && parent.key === 'days') days.push({ stops: [] });
      stack.push({ kind: c, key: c === '[' ? entryKey : entryKey, start: i });
      key = undefined;
    } else if (c === '}' || c === ']') {
      const entry = stack.pop();
      const parent = stack[stack.length - 1];
      if (c === '}' && entry && parent?.kind === '[' && parent.key === 'stops') {
        try {
          cur().stops.push(JSON.parse(text.slice(entry.start, i + 1)));
        } catch {
          /* objet incomplet */
        }
      }
    }
  }
  return days;
}

export const nearbySchema = {
  type: 'object',
  properties: { suggestions: { type: 'array', items: stopSchema } },
  required: ['suggestions'],
};

/** Détour maximal (km) pour une étape ajoutée en chemin, selon le moyen de transport. */
export const maxDetourKm = (transport: 'walk' | 'transit' | 'car') => (transport === 'car' ? 15 : transport === 'transit' ? 2.5 : 1.2);

/** Trois choses à voir ou à faire juste après une étape, sans trop s'écarter du trajet vers la suivante. */
export function buildNearbyPrompt(trip: Trip, day: Day, stop: Stop, language: Language, exclude: string[], freeMin?: number): string {
  const idx = day.stops.findIndex((s) => s.id === stop.id);
  const next = day.stops.slice(idx + 1).find((s) => !s.placeholder) ?? day.end;
  const transport = trip.mode === 'roadtrip' ? 'car' : trip.options.transport;
  const detour = maxDetourKm(transport);
  const weekday = weekdayName(day.date, 'en');
  return [
    `Suggest 3 different things to see or do right after "${stop.name}" ${placeText(stop)}${stop.city ? ` in ${stop.city}` : ''}.`,
    next ? `The traveller then continues to ${placeText(next)}: each suggestion must be on the way or very close, adding at most ${detour} km of detour.` : `Each suggestion must be within ${detour} km.`,
    `The traveller moves ${TRANSPORT_TEXT[transport]}. Planned arrival around ${stop.time ? `${stop.time} + ${stop.durationMin} min` : 'the afternoon'}.`,
    weekday ? `It must be open on ${weekday} ${day.date} at that time.` : `Prefer places open every day.`,
    trip.options.interests.length ? `Favour: ${interestText(trip.options.interests)}.` : '',
    freeMin
      ? `The traveller has about ${freeMin} minutes of free time before the next planned stop: getting there plus the visit must fit in that time (visit durations 15 to ${Math.max(20, Math.min(90, freeMin - 10))} minutes).`
      : '',
    `Variety: for example a sight, a short activity or viewpoint, and a café or local spot. Visit durations 20 to 90 minutes unless said otherwise. Set meal to "none" unless it is a restaurant.`,
    exclude.length ? `STRICT: never suggest: ${exclude.slice(-MAX_EXCLUDE).join('; ')}.` : '',
    `Accurate real-world coordinates. Write descriptions in ${LANGUAGE_NAME[language]}.`,
  ]
    .filter(Boolean)
    .join('\n');
}
