import follow from 'follow-redirects'
import fs from 'fs'

const { https } = follow

export const sources = [
  {
    page: 'https://www.data.gouv.fr/fr/datasets/liste-des-communes-couvertes-par-des-operations-de-revitalisation-de-territoire/#/resources',
    data: 'https://www.data.gouv.fr/fr/datasets/r/17a6bc80-297a-4dc2-b98c-3edc12161bc0',
    downloadPath: './data/ort.csv',
    // deactivatedBecauseOfDownloadBug: 'https://www.data.gouv.fr/fr/datasets/liste-des-communes-couvertes-par-des-operations-de-revitalisation-de-territoire/#/discussions',
  },
  {
    page: 'https://www.data.gouv.fr/fr/datasets/programme-action-coeur-de-ville/',
    data: 'https://www.data.gouv.fr/api/1/datasets/r/8b6f422b-cbdf-459a-9a16-d6be4b92d91a',
    downloadPath: './data/coeur-de-ville.csv',
  },
  {
    page: 'https://www.data.gouv.fr/datasets/registre-national-dimmatriculation-des-coproprietes/',
    data: 'https://www.data.gouv.fr/fr/datasets/r/3ea8e2c3-0038-464a-b17e-cd5c91f65ce2',
    downloadPath: './data/rnc-data-gouv-with-qpv.csv'
  }
]

export const downloadFile = (source, httpClient = https, fileSystem = fs) => {
  return new Promise((resolve, reject) => {
    const file = fileSystem.createWriteStream(source.downloadPath)

    file.on('error', (err) => {
      reject(
        new Error(`Failed to write ${source.downloadPath}: ${err.message}`)
      )
    })

    httpClient
      .get(source.data, (response) => {
        if (response.statusCode !== 200) {
          file.close()
          fileSystem.unlink(source.downloadPath, () => {})
          reject(
            new Error(
              `Failed to download ${source.data}: HTTP ${response.statusCode}`
            )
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

export const downloadAllFiles = (
  sourcesToDownload = sources,
  httpClient = https,
  fileSystem = fs
) => {
  const activeSources = sourcesToDownload.filter(
    (source) => !source.deactivatedBecauseOfDownloadBug
  )

  return Promise.all(
    activeSources.map((source) => downloadFile(source, httpClient, fileSystem))
  )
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
