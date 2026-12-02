import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { buildCoproTiles } from '../../lib/build-copro-tiles.mjs'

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

describe('buildCoproTiles', () => {
  let cwd
  let dataDir
  let outputDir

  beforeEach(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'copro-test-'))

    dataDir = path.join(cwd, 'data')
    outputDir = path.join(dataDir, 'copro_tiles')

    fs.mkdirSync(dataDir, { recursive: true })

    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    fs.rmSync(cwd, { recursive: true, force: true })
  })

  function createCsv(rows, columns = EXPECTED_COLUMNS) {
    const header = columns.join(',')

    const escapeCsvValue = (value) => {
      const stringValue = String(value ?? '')

      // Échappe les valeurs contenant des caractères spéciaux CSV.
      if (/[",\r\n]/.test(stringValue)) {
        return `"${stringValue.replace(/"/g, '""')}"`
      }

      return stringValue
    }

    const content = [
      header,
      ...rows.map((row) =>
        columns.map((column) => escapeCsvValue(row[column])).join(','),
      ),
    ].join('\n')

    fs.writeFileSync(
      path.join(dataDir, 'rnc-data-gouv-with-qpv.csv'),
      content,
      'utf8',
    )
  }

  function validRow(overrides = {}) {
    return {
      longitude: '2.3522',
      latitude: '48.8566',
      numero_immatriculation: 'AB123456789',
      nom_usage_copropriete: 'Copropriété Paris',
      adresse_reference: '10 rue de Paris',
      code_officiel_commune: '75056',
      nom_officiel_commune: 'Paris',
      code_officiel_departement: '75',
      code_officiel_region: '11',
      code_officiel_epci: '200054781',
      nombre_total_lots: '20',
      nombre_lots_habitation: '15',
      periode_construction: '1948-1974',
      ...overrides,
    }
  }

  async function readTile(key) {
    const file = path.join(outputDir, `${key}.ndjson`)

    const content = fs.readFileSync(file, 'utf8')

    return content
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
  }

  // 1. Fichier CSV absent en développement
  it('ne génère pas de tuiles si le CSV est absent en développement', async () => {
    const result = await buildCoproTiles({
      cwd,
      env: { NODE_ENV: 'development' },
    })

    expect(result).toBeUndefined()
    expect(console.warn).toHaveBeenCalled()
    expect(fs.existsSync(outputDir)).toBe(false)
  })

  // 2. Fichier CSV absent en production
  it('lève une erreur si le CSV est absent en production', async () => {
    await expect(
      buildCoproTiles({
        cwd,
        env: { NODE_ENV: 'production' },
      }),
    ).rejects.toThrow('Fichier RNC introuvable, abandon du build.')
  })

  // 3. Génération correcte des tuiles
  it('génère un fichier NDJSON avec les données attendues', async () => {
    createCsv([validRow()])

    const meta = await buildCoproTiles({ cwd })

    expect(meta.rows_kept).toBe(1)
    expect(meta.total_rows_processed).toBe(1)
    expect(meta.tiles).toEqual(['97_4'])
    expect(meta.tile_deg).toBe(0.5)

    const records = await readTile('97_4')

    expect(records).toHaveLength(1)

    expect(records[0]).toEqual({
      id: 'AB123456789',
      nom: 'Copropriété Paris',
      adresse: '10 rue de Paris',
      codeCommune: '75056',
      nomCommune: 'Paris',
      codeDep: '75',
      codeReg: '11',
      epci: '200054781',
      lotsTotal: '20',
      lotsHab: '15',
      periode: '1948-1974',
      lat_d: 48.8566,
      lon_d: 2.3522,
    })
  })

  // 4. Coordonnées invalides
  it('ignore les lignes avec des coordonnées invalides', async () => {
    createCsv([
      validRow(),
      validRow({ latitude: 'invalid' }),
      validRow({ longitude: '' }),
      validRow({ latitude: '91' }),
      validRow({ longitude: '181' }),
      validRow({ latitude: '-91' }),
      validRow({ longitude: '-181' }),
    ])

    const meta = await buildCoproTiles({ cwd })

    expect(meta.total_rows_processed).toBe(7)
    expect(meta.rows_kept).toBe(1)
    expect(meta.tiles).toHaveLength(1)
  })

  // 5. Conversion des virgules décimales
  it('accepte les coordonnées avec une virgule décimale', async () => {
    createCsv([
      validRow({
        longitude: '2,3522',
        latitude: '48,8566',
      }),
    ])

    const meta = await buildCoproTiles({ cwd })

    expect(meta.rows_kept).toBe(1)

    const records = await readTile('97_4')

    expect(records[0].lat_d).toBe(48.8566)
    expect(records[0].lon_d).toBe(2.3522)
  })

  // 6. Plusieurs tuiles
  it('répartit les copropriétés dans différentes tuiles', async () => {
    createCsv([
      validRow({
        latitude: '48.8566',
        longitude: '2.3522',
      }),
      validRow({
        latitude: '49.1',
        longitude: '2.3522',
        numero_immatriculation: 'AB222222222',
      }),
    ])

    const meta = await buildCoproTiles({ cwd })

    expect(meta.tiles).toContain('97_4')
    expect(meta.tiles).toContain('98_4')
    expect(meta.tiles).toHaveLength(2)
    expect(meta.rows_kept).toBe(2)
  })

  // 7. Validation des colonnes obligatoires
  it('lève une erreur lorsque des colonnes obligatoires sont absentes', async () => {
    const columns = EXPECTED_COLUMNS.filter((column) => column !== 'longitude')

    createCsv([], columns)

    await expect(buildCoproTiles({ cwd })).rejects.toThrow(
      /Colonnes obligatoires manquantes/,
    )
  })

  // 8. Génération des métadonnées
  it('génère correctement le fichier meta.json', async () => {
    createCsv([
      validRow(),
      validRow({
        latitude: '49.1',
        numero_immatriculation: 'AB222222222',
      }),
    ])

    const meta = await buildCoproTiles({ cwd })

    const metaPath = path.join(outputDir, 'meta.json')

    expect(fs.existsSync(metaPath)).toBe(true)

    const savedMeta = JSON.parse(fs.readFileSync(metaPath, 'utf8'))

    expect(savedMeta).toEqual(meta)
    expect(savedMeta.version).toBe(1)
    expect(savedMeta.tile_deg).toBe(0.5)
    expect(savedMeta.total_rows_processed).toBe(2)
    expect(savedMeta.rows_kept).toBe(2)
  })

  // 9. Suppression des anciennes tuiles
  it('supprime les anciennes tuiles avant de générer les nouvelles', async () => {
    fs.mkdirSync(outputDir, { recursive: true })

    fs.writeFileSync(
      path.join(outputDir, 'ancienne-tuile.ndjson'),
      'ancienne donnée',
    )

    createCsv([validRow()])

    await buildCoproTiles({ cwd })

    expect(fs.existsSync(path.join(outputDir, 'ancienne-tuile.ndjson'))).toBe(
      false,
    )

    expect(fs.existsSync(path.join(outputDir, '97_4.ndjson'))).toBe(true)
  })

  // 10. Plusieurs lignes dans la même tuile
  it('écrit plusieurs copropriétés dans le même fichier NDJSON', async () => {
    createCsv([
      validRow(),
      validRow({
        numero_immatriculation: 'AB222222222',
      }),
      validRow({
        numero_immatriculation: 'AB333333333',
      }),
    ])

    const meta = await buildCoproTiles({ cwd })

    const records = await readTile('97_4')

    expect(meta.rows_kept).toBe(3)
    expect(records).toHaveLength(3)
    expect(records.map((r) => r.id)).toEqual([
      'AB123456789',
      'AB222222222',
      'AB333333333',
    ])
  })

  it('lève une erreur si le CSV est vide ou ne contient que des lignes vides', async () => {
    const csvPath = path.join(dataDir, 'rnc-data-gouv-with-qpv.csv')

    // Cas 1 : fichier totalement vide
    fs.writeFileSync(csvPath, '', 'utf8')

    await expect(buildCoproTiles({ cwd })).rejects.toThrow(
      'CSV vide ou en-tête introuvable.',
    )

    // Cas 2 : fichier contenant uniquement des lignes vides
    fs.writeFileSync(csvPath, '\n\n   \n', 'utf8')

    await expect(buildCoproTiles({ cwd })).rejects.toThrow(
      'CSV vide ou en-tête introuvable.',
    )
  })

  it('limite les flux ouverts à 64 et évince le moins récemment utilisé (LRU)', async () => {
    const rows = []

    // Génère 65 tuiles différentes.
    for (let i = 0; i < 65; i++) {
      rows.push(
        validRow({
          latitude: String(i * 0.5),
          longitude: '2.3522',
          numero_immatriculation: `COPRO-${i}`,
        }),
      )
    }

    createCsv(rows)

    const meta = await buildCoproTiles({ cwd })

    // Vérifie que les 65 copropriétés ont été conservées.
    expect(meta.total_rows_processed).toBe(65)
    expect(meta.rows_kept).toBe(65)

    // Vérifie que 65 tuiles ont été générées.
    expect(meta.tiles).toHaveLength(65)

    // Vérifie que les 65 fichiers NDJSON existent.
    for (let i = 0; i < 65; i++) {
      const key = `${Math.floor((i * 0.5) / 0.5)}_4`

      const file = path.join(outputDir, `${key}.ndjson`)

      expect(fs.existsSync(file)).toBe(true)

      const records = fs.readFileSync(file, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))

      expect(records).toHaveLength(1)
      expect(records[0].id).toBe(`COPRO-${i}`)
    }
  })

  it('évince le flux LRU et le recrée lorsqu’une tuile est réutilisée', async () => {
    const rows = []

    // Création de 64 tuiles.
    for (let i = 0; i < 64; i++) {
      rows.push(
        validRow({
          latitude: String(i * 0.5),
          longitude: '2.3522',
          numero_immatriculation: `COPRO-${i}`,
        }),
      )
    }

    // Réutilisation de la première tuile :
    // elle devient la plus récemment utilisée.
    rows.push(
      validRow({
        latitude: '0',
        longitude: '2.3522',
        numero_immatriculation: 'COPRO-64',
      }),
    )

    // Création d'une 65e tuile différente.
    rows.push(
      validRow({
        latitude: '32',
        longitude: '2.3522',
        numero_immatriculation: 'COPRO-65',
      }),
    )

    // La tuile 1 devient la moins récemment utilisée.
    // On la réutilise pour vérifier sa réouverture.
    rows.push(
      validRow({
        latitude: '0.5',
        longitude: '2.3522',
        numero_immatriculation: 'COPRO-66',
      }),
    )

    createCsv(rows)

    const meta = await buildCoproTiles({ cwd })

    expect(meta.total_rows_processed).toBe(67)
    expect(meta.rows_kept).toBe(67)
    expect(meta.tiles).toHaveLength(65)

    const firstTile = await readTile('0_4')
    const secondTile = await readTile('1_4')

    expect(firstTile).toHaveLength(2)
    expect(firstTile.map((record) => record.id)).toEqual([
      'COPRO-0',
      'COPRO-64',
    ])

    expect(secondTile).toHaveLength(2)
    expect(secondTile.map((record) => record.id)).toEqual([
      'COPRO-1',
      'COPRO-66',
    ])
  })
})
