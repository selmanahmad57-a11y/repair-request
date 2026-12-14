// Services externes factices pour les tests e2e : aucun appel réseau réel en test.
//
// 1. Registre des entreprises (API Recherche d'entreprises), GET /search?q=<SIRET>, même forme de réponse.
//    Le scénario dépend du 4e chiffre du SIRET (préfixe « 999 », absent du répertoire SIRENE) :
//   9991… établissement actif, code NAF autorisé       9992… établissement fermé
//   9993… code NAF non autorisé                        9994… inconnu du registre
//   9995… limite de requêtes atteinte (HTTP 429)
//
// 2. Géocodage (Géoplateforme / Base Adresse Nationale), GET /geocodage/search?q=…, GeoJSON. Une adresse contenant
//    « introuvable » n'est pas trouvée ; « indisponible » renvoie HTTP 429 ; toute autre est placée à Angers.
import { createServer } from "node:http";

const port = Number(process.env.COMPANY_REGISTRY_MOCK_PORT ?? "3999");

function establishment(siret, overrides = {}) {
  return {
    siret,
    activite_principale: "45.20A",
    activite_principale_naf25: "95.31G",
    adresse: "12 RUE DES ESSAIS 49000 ANGERS",
    code_postal: "49000",
    libelle_commune: "ANGERS",
    latitude: "47.4712",
    longitude: "-0.5518",
    etat_administratif: "A",
    liste_enseignes: ["GARAGE DES ESSAIS"],
    nom_commercial: null,
    statut_diffusion_etablissement: "O",
    ...overrides,
  };
}

function body(siret, overrides) {
  return {
    results: [
      {
        siren: siret.slice(0, 9),
        nom_complet: "SOCIETE DES ESSAIS (GARAGE DES ESSAIS)",
        nom_raison_sociale: "SOCIETE DES ESSAIS",
        etat_administratif: "A",
        statut_diffusion: "O",
        siege: establishment(siret, overrides),
        matching_etablissements: [establishment(siret, overrides)],
      },
    ],
    total_results: 1,
    page: 1,
    per_page: 1,
    total_pages: 1,
  };
}

const empty = { results: [], total_results: 0, page: 1, per_page: 1, total_pages: 0 };

createServer((request, response) => {
  const url = new URL(request.url ?? "/", `http://localhost:${port}`);
  const send = (status, payload, headers = {}) => {
    response.writeHead(status, { "content-type": "application/json", ...headers });
    response.end(JSON.stringify(payload));
  };
  if (url.pathname === "/health") return send(200, { ok: true });
  if (url.pathname === "/geocodage/search") {
    const q = (url.searchParams.get("q") ?? "").toLowerCase();
    if (q.includes("indisponible")) return send(429, { erreur: "Trop de requêtes" }, { "retry-after": "5" });
    if (q.includes("introuvable")) return send(200, { type: "FeatureCollection", features: [], query: q });
    return send(200, {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: { type: "Point", coordinates: [-0.5545, 47.4739] },
          properties: { label: "12 Rue des Essais 49000 Angers", score: 0.93, type: "housenumber", postcode: "49000", city: "Angers" },
        },
      ],
      query: q,
    });
  }
  if (url.pathname !== "/search") return send(404, { erreur: "introuvable" });
  const siret = url.searchParams.get("q") ?? "";
  switch (siret.slice(0, 4)) {
    case "9991":
      return send(200, body(siret));
    case "9992":
      return send(200, body(siret, { etat_administratif: "F" }));
    case "9993":
      return send(200, body(siret, { activite_principale: "47.11F", activite_principale_naf25: "47.11F" }));
    case "9995":
      return send(429, { erreur: "Trop de requêtes" }, { "retry-after": "1" });
    default:
      return send(200, empty);
  }
}).listen(port, () => console.info(`registre factice sur le port ${port}`));
