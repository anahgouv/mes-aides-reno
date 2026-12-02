import fs from 'node:fs'
import path from 'node:path'
import Papa from 'papaparse'
import { fileURLToPath } from 'node:url'

// Réglages
const TILE_DEG = 0.5  
const CSV_FILENAME = 'rnc-data-gouv-with-qpv.csv'
// Colonnes obligatoires utilisées par le générateur de tuiles copro.
const EXPECTED_COLUMNS = [
  'longitude',
  'latitude',
  'numero_immatriculation',
  'nom_usage_copropriete',
  'adresse_reference',
  'code_officiel_commune',
  'nom_officiel_commune',
  'code_officiel_departement',
  'code_officiel_region',
  'code_officiel_epci',
  'nombre_total_lots',
  'nombre_lots_habitation',
  'periode_construction',
]
function toNum(v) {
  if (v == null) return null
  const s = String(v).trim()
  // Refuse les valeurs vides.
  if (s === '') return null
  const n = Number(s.replace(',', '.'))

  return Number.isFinite(n) ? n : null
}

function tileKey(lat, lon) {
  const iLat = Math.floor(lat / TILE_DEG)
  const iLon = Math.floor(lon / TILE_DEG)
  return `${iLat}_${iLon}`
}
/**
 * Génère les fichiers NDJSON à partir du fichier CSV des copropriétés.
 * Cette fonction est exportée afin de pouvoir être appelée directement
 * depuis les tests Vitest sans lancer un nouveau processus Node.js.
 */
export async function buildCoproTiles({
  cwd = process.cwd(),
  env = process.env,
} = {}) {
  const inPath = path.join(cwd, 'data', CSV_FILENAME)
  const outDir = path.join(cwd, 'data', 'copro_tiles')
  // Vérifie la présence du fichier CSV avant de commencer le traitement.
  if (!fs.existsSync(inPath)) {
    if (env.NODE_ENV === 'production') {
      throw new Error('Fichier RNC introuvable, abandon du build.')
    }
    console.warn(
      '⚠ Fichier RNC introuvable, les tuiles copro ne seront pas générées.',
    )
    return
  }
  // Supprime les anciennes tuiles pour éviter de conserver des données obsolètes.
  fs.rmSync(outDir, { recursive: true, force: true })
  // Crée le répertoire de destination s'il n'existe pas.
  fs.mkdirSync(outDir, { recursive: true })

  const streams = new Map()
  let tick = 0

  function getStream(key) {
    tick++
    // Vérifie si un flux existe déjà pour cette tuile.
    const existing = streams.get(key)
    if (existing) {
      existing.lastUsed = tick
      return existing.ws
    }
    // Limite le nombre de fichiers ouverts simultanément à 64.
    if (streams.size >= 64) {
      let lruKey = null
      let lruTick = Infinity
      for (const [k, v] of streams.entries()) {
        if (v.lastUsed < lruTick) {
          lruTick = v.lastUsed
          lruKey = k
        }
      }
      if (lruKey) {
        streams.get(lruKey).ws.end()
        streams.delete(lruKey)
      }
    }
    // Construit le chemin du fichier NDJSON correspondant à la tuile.
    const file = path.join(outDir, `${key}.ndjson`)

    // Ouvre un flux d'écriture en mode ajout.
    const ws = fs.createWriteStream(file, { flags: 'a', encoding: 'utf8' })
    // Stocke le flux et son dernier instant d'utilisation.
    streams.set(key, { ws, lastUsed: tick })
    return ws
  }

  const tiles = new Set()
  let total = 0
  // Nombre de lignes conservées après validation des coordonnées.
  let kept = 0
  try {
    await new Promise((resolve, reject) => {
      const readStream = fs.createReadStream(inPath, { encoding: 'utf8' })
      console.log(
        `Début de la génération des tuiles copro depuis : ${CSV_FILENAME}`,
      )
      Papa.parse(readStream, {
        header: true,
        skipEmptyLines: true,
        beforeFirstChunk: (chunk) => {
          const firstLine = chunk
            .split(/\r\n|\n|\r/)
            .find((line) => line.trim() !== '')

          if (!firstLine) {
            throw new Error('CSV vide ou en-tête introuvable.')
          }
          const columns = Papa.parse(firstLine, {
            delimiter: ',',
            skipEmptyLines: true,
          }).data[0]
          validateColumns(columns)

          console.log(
            'Structure CSV validée :',
            EXPECTED_COLUMNS.length,
            'colonnes obligatoires vérifiées',
          )
          console.log('Traitement des données en cours...')
          return chunk
        },
        step: (results) => {
          total++
          const r = results.data || {}

          let lon = toNum(r['longitude'])
          let lat = toNum(r['latitude'])

          if (lat == null || lon == null) return
          if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return

          const out = {
            id: r['numero_immatriculation'] ?? null,
            nom: r['nom_usage_copropriete'] ?? null,
            adresse: r['adresse_reference'] ?? null,
            codeCommune: r['code_officiel_commune'] ?? null,
            nomCommune: r['nom_officiel_commune'] ?? null,
            codeDep: r['code_officiel_departement'] ?? null,
            codeReg: r['code_officiel_region'] ?? null,
            epci: r['code_officiel_epci'] ?? null,
            lotsTotal: r['nombre_total_lots'] ?? null,
            lotsHab: r['nombre_lots_habitation'] ?? null,
            periode: r['periode_construction'] ?? null,
            lat_d: lat,
            lon_d: lon,
          }

          const key = tileKey(lat, lon)
          tiles.add(key)

          const ws = getStream(key)
          ws.write(JSON.stringify(out) + '\n')
          kept++
        },
        complete: () => resolve(),
        error: (err) => reject(err),
      })
    })

    // Attend la fermeture effective de tous les flux d'écriture
    // avant de générer les métadonnées.
    await Promise.all(
      [...streams.values()].map(
        ({ ws }) =>
          new Promise((resolve, reject) => {
            ws.once('error', reject)
            ws.end(resolve)
          }),
      ),
    )

    // Écrit les métadonnées dans le fichier meta.json.
    const meta = {
      version: 1,
      tile_deg: TILE_DEG,
      tiles: Array.from(tiles),
      total_rows_processed: total,
      rows_kept: kept,
    }

    fs.writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify(meta))
    console.log('Génération terminée')
    console.log(`Lignes traitées : ${total.toLocaleString('fr-FR')}`)
    console.log(`✅ Lignes conservées : ${kept.toLocaleString('fr-FR')}`)
    console.log(`Tuiles générées : ${tiles.size}`)
    console.log(`Sortie : ${outDir}`)
    return meta
  } finally {
    // Sécurise la fermeture des flux encore ouverts en cas d'erreur.
    for (const { ws } of streams.values()) {
      ws.end()
    }
  }
}

// Vérifie la présence des colonnes obligatoires du CSV.
function validateColumns(columns) {
  const actual = columns.map((c) => c.trim())

  const missing = EXPECTED_COLUMNS.filter((c) => !actual.includes(c))
  // Arrête le traitement si des colonnes obligatoires sont manquantes.
  if (missing.length > 0) {
    throw new Error(
      `❌ CSV INVALIDE : ${CSV_FILENAME}\n` +
        `Colonnes obligatoires manquantes :\n` +
        missing.map((c) => `  - ${c}`).join('\n'),
    )
  }
}

/**
 * Fonction principale exécutée lorsque le fichier est lancé directement avec Node.js.
 *
 * Elle délègue la génération à buildCoproTiles() et gère les erreurs
 * en définissant un code de sortie non nul en cas d'échec.
 */
async function main() {
  try {
    await buildCoproTiles()
  } catch (error) {
    console.error(error)
    process.exitCode = 1
  }
}

const currentFile = fileURLToPath(import.meta.url)
// Vérifie que le fichier est exécuté directement et non importé.
// Si c'est le cas, lance la fonction principale.
if (process.argv[1] && path.resolve(process.argv[1]) === currentFile) {
  main()
}