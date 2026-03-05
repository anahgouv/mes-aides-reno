import follow from 'follow-redirects'
import fs from 'fs'
import env from '@next/env'
const { loadEnvConfig } = env

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== 'production')

const { https } = follow

function requireEnv(name) {
  const value = process.env[name]
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return value
}

function buildSource(page, data, fileName) {
  return {
    page,
    data,
    downloadPath: `./data/${fileName}`,
    deactivatedBecauseOfDownloadBug: !page || !data,
  }
}

function buildSources() {
  const MAIR_DG_ORT_PAGE_URL = requireEnv('MAIR_DG_ORT_PAGE_URL')
  const MAIR_DG_ORT_DATA_URL = requireEnv('MAIR_DG_ORT_DATA_URL')
  const MAIR_DG_COEUR_VILLE_PAGE_URL = requireEnv(
    'MAIR_DG_COEUR_VILLE_PAGE_URL',
  )
  const MAIR_DG_COEUR_VILLE_DATA_URL = requireEnv(
    'MAIR_DG_COEUR_VILLE_DATA_URL',
  )
  const MAIR_DG_RNC_PAGE_URL = requireEnv('MAIR_DG_RNC_PAGE_URL')
  const MAIR_DG_RNC_DATA_URL = requireEnv('MAIR_DG_RNC_DATA_URL')

  return [
    buildSource(MAIR_DG_ORT_PAGE_URL, MAIR_DG_ORT_DATA_URL, 'ort.csv'),
    buildSource(
      MAIR_DG_COEUR_VILLE_PAGE_URL,
      MAIR_DG_COEUR_VILLE_DATA_URL,
      'coeur-de-ville.csv',
    ),
    buildSource(
      MAIR_DG_RNC_PAGE_URL,
      MAIR_DG_RNC_DATA_URL,
      'rnc-data-gouv-with-qpv.csv',
    ),
  ]
}

export const downloadFile = (source, httpClient = https, fileSystem = fs) => {
  return new Promise((resolve, reject) => {
    const file = fileSystem.createWriteStream(source.downloadPath)

    file.on('error', (err) => {
      reject(
        new Error(`Failed to write ${source.downloadPath}: ${err.message}`),
      )
    })

    httpClient
      .get(source.data, (response) => {
        if (response.statusCode !== 200) {
          file.close()
          fileSystem.unlink(source.downloadPath, () => {})
          reject(
            new Error(
              `Failed to download ${source.data}: HTTP ${response.statusCode}`,
            ),
          )
          return
        }

        response.pipe(file)

        file.on('finish', () => {
          file.close()
          console.log(`Download of ${source.downloadPath} completed`)
          resolve()
        })
      })
      .on('error', (err) => {
        file.close()
        fileSystem.unlink(source.downloadPath, () => {})
        reject(new Error(`Failed to download ${source.data}: ${err.message}`))
      })
  })
}

function getSkippedFiles() {
  const raw = process.env.MAIR_SKIP_DOWNLOAD_DATA || ''
  return raw
    .split(',')
    .map((f) => f.trim())
    .filter(Boolean)
}

function isSkipped(source, skippedFiles) {
  const fileName = source.downloadPath.split('/').pop()
  return skippedFiles.includes(fileName)
}

export const downloadAllFiles = async (
  sourcesToDownload,
  httpClient = https,
  fileSystem = fs,
) => {
  if (!sourcesToDownload) {
    sourcesToDownload = buildSources()
  }

  const skippedFiles = getSkippedFiles()

  const activeSources = sourcesToDownload.filter(
    (source) => !source.deactivatedBecauseOfDownloadBug,
  )

  for (const source of activeSources) {
    if (isSkipped(source, skippedFiles)) {
      console.log(
        `Skipping download of ${source.downloadPath} (listed in MAIR_SKIP_DOWNLOAD_DATA), using local file.`,
      )
      continue
    }

    const backupPath = `${source.downloadPath}.bak`
    const hasLocal = fileSystem.existsSync(source.downloadPath)

    if (hasLocal) {
      fileSystem.copyFileSync(source.downloadPath, backupPath)
    }

    try {
      await downloadFile(source, httpClient, fileSystem)
    } catch (err) {
      if (hasLocal) {
        console.error(
          `Error for ${source.downloadPath}: ${err.message}. Restoring local backup.`,
        )
        fileSystem.copyFileSync(backupPath, source.downloadPath)
      } else {
        throw err
      }
    } finally {
      if (fileSystem.existsSync(backupPath)) {
        fileSystem.unlinkSync(backupPath)
      }
    }
  }
}

// Exécution directe si le script est lancé directement
const isMainModule = import.meta.url === `file://${process.argv[1]}`
if (isMainModule) {
  downloadAllFiles()
    .then(() => {
      console.log('All downloads completed successfully')
    })
    .catch((err) => {
      console.error(err.message)
      process.exit(1)
    })
}
