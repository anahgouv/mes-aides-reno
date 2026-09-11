declare namespace NodeJS {
  interface ProcessEnv {
    NEXT_PUBLIC_COMMIT_ID: string
    NEXT_PUBLIC_PACKAGE_VERSION: string
    NEXT_PUBLIC_APP_BASE_URL: string
    NEXT_PUBLIC_MATOMO_URL: string
    NEXT_PUBLIC_MATOMO_SITE_ID: string
    NEXT_PUBLIC_MARDATA_URL: string
    NEXT_PUBLIC_DPE_BASE_URL: string
    NEXT_PUBLIC_FC_BASE_URL: string
    NEXT_PUBLIC_GEO_API_BASE_URL: string
    NEXT_PUBLIC_API_ADRESSE: string
    NEXT_PUBLIC_REPOSITORY_URL: string
    NEXT_PUBLIC_ENABLE_GUICHET_BANNER: 'true' | 'false'

    MAINTENANCE_MODE: 'true' | 'false'
    MAIR_DG_ORT_PAGE_URL: string
    MAIR_DG_ORT_DATA_URL: string
    MAIR_DG_COEUR_VILLE_PAGE_URL: string
    MAIR_DG_COEUR_VILLE_DATA_URL: string
    MAIR_DG_RNC_PAGE_URL: string
    MAIR_DG_RNC_DATA_URL: string
    MAIR_GITHUB_API_BASE: string
  }
}
