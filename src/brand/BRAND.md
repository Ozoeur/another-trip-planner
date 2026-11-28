# Another Trip Planner — Charte graphique

Version 1.0 · novembre 2026

## 1. Idée

Une marque typographique, sobre et efficace. Le sigle **atp** est suivi d'une flèche : un trajet, un départ, la prochaine étape. La flèche vermillon est le seul élément graphique de la marque. Tout le reste est du noir, du blanc et de la typo.

## 2. Logo

| Fichier | Usage |
|---|---|
| `logo/logo-horizontal-*.svg` | Logo principal : en-tête du site, écran de connexion, documents, emails |
| `logo/monogram-*.svg` | Petits espaces : barre de navigation mobile, avatar, filigrane |
| `logo/wordmark-*.svg` | Quand le sigle est déjà visible ailleurs (pied de page, mentions) |
| `icon/app-icon-square.svg` + `png/app-icon-*.png` | Icône iOS / Android / PWA (le système applique son propre arrondi) |
| `icon/app-icon-rounded.svg` | Icône arrondie pour le web, les maquettes et les présentations |
| `icon/favicon.svg` + `icon/favicon.ico` | Onglet du navigateur (version simplifiée **a→**, lisible à 16 px) |

Variantes de couleur pour chaque logo :
- `color` : texte encre, flèche vermillon, fond transparent. **C'est la version par défaut.**
- `color-dark` : texte blanc, flèche vermillon, sur fond encre.
- `mono-black` / `mono-white` : une seule couleur, pour l'impression, les tampons et les fonds photo.

Le texte des logos est vectorisé : aucune police n'est nécessaire pour les afficher.

### Construction
- Sigle : Inter Display ExtraBold en minuscules, approche −0,045 em.
- Flèche : même épaisseur que le fût des lettres, centrée sur la hauteur d'x.
- Nom complet : Inter Display SemiBold, sur deux lignes, séparé du sigle par un filet à 35 % d'opacité.

### Zone de protection et tailles minimales
- Laisser autour du logo une marge au moins égale à la **hauteur du « a »**.
- Logo horizontal : 120 px de large minimum à l'écran (30 mm en impression).
- Monogramme : 48 px de large minimum. En dessous, utiliser le favicon.

### À ne pas faire
- Changer la couleur du sigle (il reste encre ou blanc ; seule la flèche est vermillon).
- Mettre le sigle en vermillon sur fond blanc, ou la flèche en vermillon sur fond vermillon.
- Déformer, incliner, ajouter une ombre, un contour ou un dégradé.
- Recomposer le logo avec une autre police ou réécrire le texte au lieu d'utiliser les SVG.
- Remplacer la flèche par un emoji ou par le caractère → d'une autre police.

## 3. Couleurs

| Nom | Hex | Rôle |
|---|---|---|
| Vermillon | `#E4572E` | Accent graphique : flèche, icônes, surlignage, grands titres (≥ 24 px) |
| Vermillon fort | `#B83A16` | Liens, texte d'accent, fond des boutons primaires |
| Vermillon clair | `#FDEEE9` | Fonds légers : badges, ligne sélectionnée, état actif |
| Encre | `#111214` | Texte, logo, fond du thème sombre |
| Papier | `#FFFFFF` | Fond principal |
| Sable | `#F4F4F2` | Surfaces : cartes, panneaux, zones secondaires |
| Trait | `#E4E4E0` | Bordures et séparateurs |
| Pierre | `#5E5E5A` | Texte secondaire |

Sémantique : succès `#0F7A5A`, attention `#A15C00`, erreur `#C62828`, info `#2251D1`.

**Proportions** : environ 90 % de neutres et 10 % de vermillon au maximum. Le vermillon signale l'action ou l'élément important. Ce n'est pas une couleur de décor.

**Contrastes vérifiés (WCAG)** :
- Vermillon sur blanc : 3,7:1. Réservé aux éléments graphiques et aux textes ≥ 24 px. **Jamais pour du texte courant.**
- Vermillon fort sur blanc : 5,75:1. OK pour le texte et pour un texte blanc sur bouton.
- Encre sur vermillon : 5,1:1. C'est le bouton primaire du thème sombre.
- Pierre sur blanc : 6,5:1. Pierre sur sable : 5,9:1.

### Thème sombre
Fond `#111214`, surface `#1B1C1F`, bordure `#2A2B2F`, texte `#F4F4F2`, texte secondaire `#A3A3A0`, liens `#F07A55`. Le bouton primaire est vermillon avec un texte encre.

## 4. Typographie

Une seule famille : **Inter**, avec ses tailles optiques (`font-optical-sizing: auto`). Aux grandes tailles, elle prend automatiquement le dessin d'Inter Display, celui du logo. Elle est gratuite (licence SIL OFL) et disponible sur Google Fonts ou via `@fontsource-variable/inter`.

| Style | Taille / interligne | Graisse | Approche |
|---|---|---|---|
| Display | 56 / 1.1 | 800 | −0,03 em |
| Titre 1 | 40 / 1.1 | 700 | −0,03 em |
| Titre 2 | 32 / 1.1 | 700 | −0,015 em |
| Titre 3 | 24 / 1.3 | 600 | −0,015 em |
| Titre 4 | 20 / 1.3 | 600 | −0,015 em |
| Corps | 16 / 1.5 | 400 | 0 |
| Corps petit | 14 / 1.5 | 400 | 0 |
| Libellé | 12 / 1.3, MAJUSCULES | 600 | +0,06 em |

Les titres sont en casse phrase (« Mes voyages », pas « Mes Voyages »). Le gras sert à hiérarchiser, pas à décorer.

## 5. Espace, formes, profondeur

- Grille de 4 px : 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80.
- Rayons : 6 px (petits contrôles), 10 px (boutons, champs), 14 px (cartes), 20 px (feuilles, modales), plein (pastilles, avatars).
- Ombres discrètes, seulement pour ce qui flotte (menus, modales). Les cartes posées se distinguent par le fond sable ou une bordure, pas par une ombre.
- Mouvement : 120 à 320 ms, avec un ease-out. Pas de rebond.

## 6. Composants (principes)

- **Bouton primaire** : fond `--color-primary`, texte `--color-on-primary`, rayon 10 px, hauteur 44 px, graisse 600. Un seul par écran.
- **Bouton secondaire** : fond transparent, bordure `--color-border`, texte `--color-text`.
- **Lien** : `--color-accent-strong`, souligné au survol.
- **Champ** : hauteur 44 px, bordure `--color-border`, focus avec un contour vermillon de 2 px.
- **Carte** : fond `--color-surface` ou blanc avec bordure, rayon 14 px, marge interne de 16 à 24 px.
- **Étape d'itinéraire** : la flèche → vermillon peut servir de séparateur entre deux lieux (« Lyon → Turin »). C'est le seul réemploi autorisé du motif de la flèche.
- **Icônes** : traits de 1,5 à 2 px, coins arrondis (par exemple Lucide ou Phosphor en style regular). Couleur `--color-text`, ou vermillon pour l'état actif.

## 7. Ton

Direct, concret, en tutoiement ou vouvoiement selon le choix de l'app (à fixer une fois pour toutes). Des phrases courtes. Pas de points d'exclamation à répétition, pas d'emojis dans l'interface.
