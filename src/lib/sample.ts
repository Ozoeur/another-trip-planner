/** Voyage d'exemple (sans IA) : deux jours à Lisbonne, pour découvrir l'app au premier lancement. */
import type { Category, Language, MealKind, Stop, Trip } from '../types';
import { DEFAULT_OPTIONS } from './storage';
import { uid } from './id';

type Row = [string, number, number, Category, number, number, string, string, MealKind?, number?];

const DAY1: Row[] = [
  ['Castelo de São Jorge', 38.7139, -9.1335, 'landmark', 120, 15, 'Château maure et vue sur toute la ville.', 'Moorish castle with views over the whole city.'],
  ['Miradouro de Santa Luzia', 38.7118, -9.1302, 'viewpoint', 20, 0, 'Belvédère fleuri sur les toits d’Alfama et le Tage.', 'Flower-lined viewpoint over Alfama’s rooftops and the Tagus.'],
  ['Taberna Sal Grosso', 38.7112, -9.1265, 'restaurant', 75, 25, 'Petite taverne de petiscos, réservez le midi.', 'Small petiscos tavern, book for lunch.', 'lunch', 2],
  ['Sé de Lisboa', 38.7098, -9.1335, 'landmark', 40, 5, 'La cathédrale romane, la plus ancienne église de la ville.', 'The Romanesque cathedral, the city’s oldest church.'],
  ['Praça do Comércio', 38.7076, -9.1365, 'landmark', 30, 0, 'Grande place ouverte sur le fleuve, au bout de la rue Augusta.', 'Grand riverside square at the end of Rua Augusta.'],
  ['Elevador de Santa Justa', 38.7121, -9.1394, 'activity', 30, 6, 'Ascenseur néogothique entre la Baixa et le Chiado.', 'Neo-Gothic lift between Baixa and Chiado.'],
  ['Cervejaria Ramiro', 38.7213, -9.1357, 'restaurant', 90, 35, 'Fruits de mer à la portugaise, ambiance animée.', 'Portuguese seafood house, lively atmosphere.', 'dinner', 2],
];
const DAY2: Row[] = [
  ['Mosteiro dos Jerónimos', 38.6979, -9.2063, 'museum', 90, 18, 'Monastère manuélin classé à l’UNESCO.', 'UNESCO-listed Manueline monastery.'],
  ['Pastéis de Belém', 38.6975, -9.2033, 'cafe', 30, 5, 'Les pastéis de nata d’origine, encore tièdes.', 'The original pastéis de nata, still warm.'],
  ['Torre de Belém', 38.6916, -9.216, 'landmark', 45, 10, 'Tour fortifiée du XVIe siècle au bord du Tage.', '16th-century fortified tower on the Tagus.'],
  ['Darwin’s Café', 38.6929, -9.2215, 'restaurant', 75, 30, 'Terrasse face au fleuve, à la Fondation Champalimaud.', 'Riverside terrace at the Champalimaud Foundation.', 'lunch', 2],
  ['MAAT', 38.6956, -9.1944, 'museum', 75, 11, 'Musée d’art et d’architecture, toit accessible.', 'Art and architecture museum with a walkable roof.'],
  ['LX Factory', 38.7035, -9.1784, 'shop', 75, 0, 'Ancienne usine reconvertie : boutiques, librairie, street art.', 'Former factory turned shops, bookstore and street art.'],
  ['Time Out Market Lisboa', 38.7069, -9.1459, 'restaurant', 75, 25, 'Halle gourmande : les meilleures adresses de la ville.', 'Food hall with the city’s best kitchens.', 'dinner', 2],
];

export function sampleTrip(lang: Language): Trip {
  const hotel = { name: 'Avenida Palace', lat: 38.7149, lng: -9.1415, city: 'Lisboa', countryCode: 'pt' };
  const toStops = (rows: Row[]): Stop[] =>
    rows.map(([name, lat, lng, category, durationMin, cost, fr, en, meal, priceLevel]) => ({
      id: uid('stop'),
      name,
      lat,
      lng,
      city: 'Lisboa',
      category,
      durationMin,
      cost,
      description: lang === 'fr' ? fr : en,
      meal,
      priceLevel,
    }));
  const now = Date.now();
  return {
    id: uid('trip'),
    name: lang === 'fr' ? 'Lisbonne (exemple)' : 'Lisbon (sample)',
    mode: 'base',
    city: 'Lisboa',
    lodging: hotel,
    days: [
      { id: uid('day'), start: hotel, end: hotel, theme: lang === 'fr' ? 'Alfama, Baixa et Chiado' : 'Alfama, Baixa and Chiado', stops: toStops(DAY1) },
      { id: uid('day'), start: hotel, end: hotel, theme: lang === 'fr' ? 'Belém au fil du Tage' : 'Belém along the Tagus', stops: toStops(DAY2) },
    ],
    options: { ...DEFAULT_OPTIONS, transport: 'transit' },
    createdAt: now,
    updatedAt: now,
  };
}
