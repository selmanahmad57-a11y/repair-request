# Audit d'accessibilité (S18)

> Référentiel visé : **WCAG 2.1 niveau AA** (RGAA 4.1 en France), §9 du cahier des charges.
> Date : décembre 2026. Périmètre : toutes les pages de la plateforme, dans les 4 langues actives (fr, en, pt, ar en RTL).
> Cet audit est **automatisé et rejoué en CI** ; il ne remplace pas un audit manuel avec des personnes en situation de handicap (voir « Reste à faire »).

## Méthode

| Vérification | Outil | Où |
|---|---|---|
| Règles WCAG 2.0/2.1 A et AA détectables automatiquement (contrastes, noms accessibles, étiquettes de formulaire, structure, ARIA, langue…) | axe-core (`@axe-core/playwright`), tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` | [tests/e2e/accessibility.spec.ts](../tests/e2e/accessibility.spec.ts) et chaque parcours e2e |
| Langue (`lang`) et sens d'écriture (`dir`) de chaque page | Playwright | idem |
| Un seul titre de niveau 1 par page | Playwright | idem |
| Contenu lisible à 320 px de large sans défilement horizontal (1.4.10) | Playwright, fenêtre de 320 × 640 | idem |
| Indicateur de focus visible sur chaque élément atteint au clavier (2.4.7) | Playwright, touche Tab | idem |
| Lien d'évitement premier au clavier (2.4.1) | Playwright | [tests/e2e/home.spec.ts](../tests/e2e/home.spec.ts) |
| Parcours complets au clavier et au toucher (demande, devis, rendez-vous, inscription garage, administration) | Playwright, projets « desktop » et « mobile » (Pixel 7) | tous les fichiers `tests/e2e/*.spec.ts` |

Pages balayées (× 4 langues) :

- **Public** : accueil, recherche de véhicule (vide et avec résultats), politique de confidentialité, page publique d'un garage, connexion et inscription garage, connexion administration.
- **Automobiliste** : pannes, description, localisation, choix des garages, coordonnées, suivi de la demande avec devis. Étape « pannes » aussi dans ses états interactifs, à 320 px : accueil avec une sélection, thème ouvert (badge « Urgent », alerte de sécurité), résultats de recherche, recherche sans résultat ([tests/e2e/accessibility.spec.ts](../tests/e2e/accessibility.spec.ts), [tests/e2e/repair-catalog.spec.ts](../tests/e2e/repair-catalog.spec.ts)).
- **Garage** : tableau de bord, profil, demandes reçues, détail d'une demande.
- **Administration** : catalogue, recherches sans résultat, nouvelle entrée, garages à vérifier, fiche d'un garage, indicateurs ; seconde authentification ([tests/e2e/admin-totp.spec.ts](../tests/e2e/admin-totp.spec.ts)).

## Résultats

| Constat | Critère | Statut |
|---|---|---|
| Page « Indicateurs » de l'administration : défilement horizontal à 320 px (intitulés longs de la liste de chiffres) | 1.4.10 Redistribution | **Corrigé** : les listes intitulé/valeur (`.details`) passent sur une colonne en écran étroit |
| Aucune autre violation axe sur les pages balayées, dans les 4 langues | A et AA automatisables | Conforme |
| Focus visible sur tous les éléments atteints au clavier | 2.4.7 | Conforme (cartes de l'étape « pannes » : contour porté par la carte, c'est-à-dire le `<label>` de la case) |
| Étape « pannes » : cases séparées de leur libellé, liste très longue | 1.3.1, 2.4.6 | **Corrigé** : cartes entièrement cliquables, symptômes fréquents, thèmes repliés, sélection en étiquettes |
| Étape « pannes » refaite d'après la maquette : thème ouvert à la place de la grille | 2.4.3 Parcours du focus | Conforme : le focus passe au titre du thème ouvert, puis revient à sa tuile avec « Tous les thèmes » ; sans JavaScript, liens `?theme=` |
| Étape « pannes » : pastilles « Les plus demandés » sans case visible | 4.1.2 Nom, rôle, valeur | Conforme : vraie case à cocher dans le `<label>` de la pastille, masquée visuellement mais annoncée (« case à cocher, cochée ») ; contour de focus sur la pastille ; état coché aussi rendu par le fond plein |
| Étape « pannes » : bouton « Continuer · N » désactivé à 0 | 3.3.2 | Conforme : désactivé seulement avec JavaScript (sans JavaScript, le serveur explique l'erreur) ; le nombre de pannes choisies est aussi annoncé dans une zone `aria-live` |
| Envoi des formulaires **sans JavaScript** sur les pages à lien personnel (`/request/<jeton>/…`) : refusé (erreur 500). Avec `Referrer-Policy: no-referrer`, le navigateur envoie `Origin: null` et Next.js rejette l'action serveur (contrôle CSRF). Avec JavaScript, aucun problème | 4.1.2 / robustesse | **À décider** : passer ces pages en `Referrer-Policy: same-origin` (aucun Referer vers l'extérieur, origine envoyée au site lui-même), ou accepter que JavaScript soit nécessaire |

Dispositions déjà en place, vérifiées par les tests : propriétés CSS logiques (RTL), cibles tactiles d'au moins 44 px (`--target-size`), messages d'erreur reliés aux champs (`aria-describedby`, `aria-invalid`, `role="alert"`), statuts annoncés (`role="status"`), saisie vocale avec alternative écrite, mouvement réduit respecté (`prefers-reduced-motion`), formulaires utilisables sans JavaScript (actions serveur), sauf l'envoi depuis les pages à lien personnel (voir ci-dessus).

## Reste à faire (manuel, avant la bêta)

- Test avec lecteurs d'écran : VoiceOver (iOS, macOS), TalkBack (Android), NVDA (Windows), en français et en arabe.
- Zoom du texte à 200 % (1.4.4) et espacement du texte (1.4.12) sur les pages principales.
- Compréhension des messages et des étapes par des utilisateurs réels (3.3.x), en particulier les non-francophones.
- Limites de temps (2.2.1) : la saisie du code de seconde authentification (administrateurs) est limitée à `admin.totp_challenge_minutes` ; les liens de connexion garage à `garage.login_link_minutes`. Une nouvelle demande reste possible à tout moment ; à confirmer acceptable lors du test manuel.
- Déclaration d'accessibilité : obligatoire ou non selon la taille de l'entité qui exploitera la plateforme ; à décider avec le juriste.
