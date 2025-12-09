const ENV_APP_BASE_URL = process.env.NEXT_PUBLIC_APP_BASE_URL; // URL principale de l’application
const MARDATA_URL = process.env.NEXT_PUBLIC_MARDATA_URL; // URL de l'API Mardata (côté serveur)
const ENV_BRANCH_URL = process.env.NEXT_PUBLIC_BRANCH_URL; // URL utilisée lors des déploiements temporaires (branches)

export default function getAppUrl(): string {
  // Utilise l'URL de la branche si disponible, sinon utilise l'URL principale
  const urlBase =
    ENV_BRANCH_URL && ENV_BRANCH_URL !== ENV_APP_BASE_URL
      ? ENV_BRANCH_URL
      : ENV_APP_BASE_URL;


  return urlBase;
}

export function getServerUrl(): string {
  return MARDATA_URL;
}
