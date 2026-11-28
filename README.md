# Another Trip Planner

Planificateur de voyages mobile-first : Gemini propose les étapes, OpenStreetMap affiche la carte et calcule les trajets. Tout est gratuit, sans serveur, et l'application s'installe sur l'écran d'accueil (PWA).

**Version en ligne :** https://another-trip-planner.vercel.app/

## Fonctionnalités

**Deux modes de voyage**

- **Point fixe** : un hôtel ou un Airbnb pour tout le séjour. Chaque jour est une boucle qui part de l'hébergement et y revient, quartier après quartier, avec des quartiers différents d'un jour à l'autre.
- **Roadtrip** : un départ et une arrivée par jour (hôtel, camping ou ville). L'arrivée d'un jour devient le départ du lendemain. Si le départ et l'arrivée sont identiques, la journée redevient une boucle. Laissez l'arrivée vide et l'IA propose une étape qui respecte votre temps de conduite maximum.

**Paramètres**, par défaut dans Réglages et modifiables pour chaque voyage :

- pauses repas (petit-déjeuner, déjeuner, dîner ; déjeuner et dîner par défaut), avec leur heure ;
- « L'IA choisit les restaurants » (activé par défaut). Désactivé, les créneaux repas restent vides, avec les boutons **Proposer** (IA) et **Choisir** (recherche) ;
- fourchette de prix des restaurants (€ à €€€€) ;
- heures de début et de fin de journée, rythme, moyen de déplacement, centres d'intérêt ;
- roadtrip : conduite maximum par jour, type d'hébergement proposé.

**Itinéraire**

- Vrais trajets et temps de parcours calculés par OSRM (voiture ou à pied). Les horaires sont recalculés à chaque modification.
- Optimisation de l'ordre des étapes, sans déplacer les repas ni les heures imposées.
- Proposer une alternative, modifier (durée, heure imposée, catégorie, prix), réordonner (glisser-déposer ou Monter / Descendre), retirer avec possibilité d'annuler, ajouter une étape par recherche.
- Lieux visités, classés par ville : l'IA ne les propose plus.
- **Ouvrir l'itinéraire du jour dans Google Maps ou Plans** (Apple Maps) pour la navigation GPS, gratuitement et sans clé.
- **Horaires d'ouverture** : l'IA reçoit le jour de la semaine et doit placer chaque visite pendant les heures d'ouverture. Les vrais horaires OpenStreetMap (via Overpass, gratuit) sont ensuite vérifiés : « Fermé ce jour-là », « Fermé à l'heure prévue · ouvre à 10:00 », « Ferme à 17:00, avant la fin de la visite ». Pensez à indiquer une date de début.
- **Météo** (Open-Meteo, gratuit, sans clé) : prévision jusqu'à 15 jours, sinon normales de saison (moyenne des 3 dernières années). L'IA privilégie l'intérieur quand il pleut, l'extérieur quand il fait beau.
- **Jours fériés** (Nager.Date, gratuit) : signalés sur la journée, transmis à l'IA, et pris en compte dans la vérification des horaires (règles « PH » d'OpenStreetMap).
- **Quota IA économisé** : en mode point fixe, jusqu'à 3 journées sont générées par appel (un voyage de 6 jours = 2 appels au lieu de 6).
- **Mode « Sur place »** : prochaine étape, temps restant, distance (géolocalisation), « Y aller », « C'est fait », « Je suis en retard » (la suite de la journée est recalculée) et « Passer cette étape ».
- **Transports en commun réels** (Transitous, gratuit) : lignes et durées des trajets, au lieu d'estimations.
- **Partage sans serveur** : le voyage tient dans un lien (et un QR code) ; l'autre appareil l'ajoute à ses voyages. Export calendrier (.ics) et version imprimable / PDF.
- **Gestion des jours** : ajouter, supprimer, réordonner ; plusieurs hébergements en mode point fixe (ex. Lisbonne puis Porto).
- **Notes, réservations et budget** par étape, budget estimé par jour et pour le voyage.
- **Ergonomie** : poignée pour réordonner au doigt, « Ajouter une étape après » (idées à proximité), bandeau « Nouvelle version disponible », guide de premier lancement avec un exemple à Lisbonne.
- Photos des lieux via Wikipédia.
- Voyages enregistrés sur l'appareil, avec export et import JSON.
- Français et anglais ; mode clair, sombre ou automatique.

## Utiliser l'application

1. Créez une clé API Gemini gratuite sur [Google AI Studio](https://aistudio.google.com/apikey).
2. Dans l'application, ouvrez **Réglages** et collez la clé. Elle reste dans votre navigateur et n'est envoyée qu'à Google.
3. Appuyez sur **Tester tous les fournisseurs** pour vérifier que la clé fonctionne et que les modèles sont disponibles sur votre compte.
4. **Planifier** → choisissez un mode, remplissez les champs, puis **Créer l'itinéraire**.

L'offre gratuite de Gemini limite fortement le nombre de requêtes par jour. L'application génère un jour par requête.

### Fournisseurs de secours (gratuits)

Quand Gemini atteint son quota, l'application essaie automatiquement, dans l'ordre, les fournisseurs pour lesquels vous avez saisi une clé dans **Réglages → Fournisseurs de secours** :

| Fournisseur | Offre gratuite | Modèle par défaut | Accès |
| --- | --- | --- | --- |
| [Groq](https://console.groq.com/keys) | sans carte bancaire, quotas journaliers généreux | `openai/gpt-oss-120b` | via le relais `/api/llm` |
| [Cerebras](https://cloud.cerebras.ai/) | sans carte bancaire, environ 1 M de tokens par jour | `gpt-oss-120b` | via le relais `/api/llm` |
| [Mistral](https://console.mistral.ai/api-keys) | offre « Experiment » (vérification par téléphone) | `mistral-small-latest` | direct |
| [OpenRouter](https://openrouter.ai/settings/keys) | modèles `:free`, environ 50 requêtes par jour | `openrouter/free` | direct |

- Un fournisseur qui atteint son quota est mis en pause (selon le délai qu'il indique, 1 h pour un quota journalier), pour ne pas gaspiller d'appels.
- Si un modèle est retiré par un fournisseur, l'application en choisit un autre disponible chez lui.
- Groq et Cerebras refusent les appels directs depuis un navigateur (CORS). Ils passent donc par une petite fonction Vercel (`api/llm.ts`) qui transmet la requête sans rien stocker et n'accepte que ces deux services.
- **Tester tous les fournisseurs** dans Réglages vérifie chaque clé.

## Développement

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # tests unitaires (Vitest)
npm run build    # vérification des types + build de production
```

Pour ne pas ressaisir la clé en local, copiez `.env.example` vers `.env.local` et remplissez `VITE_GEMINI_API_KEY`.

### Déploiement

Le site est hébergé sur Vercel, qui redéploie automatiquement à chaque push sur `main`. La GitHub Action `.github/workflows/ci.yml` lance les tests et le build à chaque push.

### Architecture

```
src/
  types.ts              modèle : Trip → Day → Stop
  state.ts              état de l'application et actions (génération, édition, sauvegarde)
  i18n.ts               textes FR / EN
  lib/route.ts          optimisation de l'ordre, horaires, créneaux repas
  lib/links.ts          liens Google Maps / Plans
  lib/storage.ts        localStorage, options par défaut, export/import
  services/prompts.ts   prompts et lecture des réponses Gemini
  services/gemini.ts    chaîne de fournisseurs, appels Gemini (sortie JSON structurée), pauses sur quota
  services/providers.ts Groq, Cerebras, Mistral, OpenRouter (API compatibles OpenAI)
api/llm.ts              fonction Vercel : relais vers Groq et Cerebras
  services/routing.ts   trajets OSRM (FOSSGIS), estimation si indisponible
  services/nominatim.ts recherche de lieux OpenStreetMap
  services/wiki.ts      photos Wikipédia
  services/openingHours.ts horaires OpenStreetMap (Overpass)
  services/weather.ts    météo Open-Meteo (prévision / normales)
  services/holidays.ts   jours fériés Nager.Date, pays via Nominatim
  services/dayContext.ts météo + férié de chaque journée
  lib/idb.ts             caches IndexedDB (photos, horaires, pays, fériés)
  lib/share.ts           lien de partage compressé, export .ics
e2e/                     tests Playwright (npm run test:e2e)
  brand/tokens.css       charte graphique (tokens de couleur, typo, rayons) — ne pas modifier
public/brand/            logos, icônes d'app et favicon de la charte (charte v1.1 : framboise et ciel)
  lib/opening.ts        ouvert / fermé à l'heure prévue (bibliothèque opening_hours)
  components/           interface (onglets, feuilles modales, carte Leaflet)
```

## Pourquoi pas l'API Google Maps ?

Depuis mars 2025, Google Maps Platform ne donne plus de crédit mensuel global, mais un quota gratuit par API. Il faut quand même un compte de facturation avec une carte bancaire, et une clé utilisée dans le navigateur peut être copiée par n'importe qui. L'application garde donc OpenStreetMap pour la carte, la recherche et les trajets, et passe la main à Google Maps ou à Plans par des **liens d'itinéraire**. Ces liens sont gratuits, illimités, ne demandent pas de clé, et ouvrent la navigation GPS sur le téléphone. Google Maps accepte 9 étapes intermédiaires par lien : au-delà, l'application découpe l'itinéraire en plusieurs liens.

## Crédits

Cartes © contributeurs [OpenStreetMap](https://www.openstreetmap.org/copyright). Itinéraires : [OSRM](https://project-osrm.org/) via [FOSSGIS](https://routing.openstreetmap.de/). Recherche : [Nominatim](https://nominatim.org/). Photos : Wikipédia / Wikimedia Commons. Suggestions : Google Gemini.
