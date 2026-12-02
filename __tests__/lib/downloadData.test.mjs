import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { EventEmitter } from 'events'
import { downloadFile, downloadAllFiles } from '../../lib/downloadData.mjs'

// Mock pour créer un WriteStream simulé
const createMockWriteStream = () => {
  const stream = new EventEmitter()
  stream.close = vi.fn()
  return stream
}

// Mock pour créer une réponse HTTP simulée
const createMockResponse = (statusCode) => {
  const response = new EventEmitter()
  response.statusCode = statusCode
  response.pipe = vi.fn((destination) => {
    // Simuler la fin du téléchargement après pipe
    setImmediate(() => destination.emit('finish'))
    return destination
  })
  return response
}

// Mock pour créer un client HTTP simulé
const createMockHttpClient = (statusCode = 200, shouldError = false) => {
  return {
    get: vi.fn((url, callback) => {
      const request = new EventEmitter()

      if (shouldError) {
        setImmediate(() => request.emit('error', new Error('Network error')))
      } else {
        const response = createMockResponse(statusCode)
        setImmediate(() => callback(response))
      }

      return request
    }),
  }
}

// Mock pour le système de fichiers avec validation support
const createMockFileSystem = (shouldWriteError = false) => {
  const mockStream = createMockWriteStream()

  if (shouldWriteError) {
    setImmediate(() => mockStream.emit('error', new Error('Disk full')))
  }

  return {
    createWriteStream: vi.fn(() => mockStream),
    unlink: vi.fn((path, callback) => callback()),
    existsSync: vi.fn(() => false),
    copyFileSync: vi.fn(),

    unlinkSync: vi.fn(),
    _mockStream: mockStream,
  }
}

describe('downloadData', () => {
  const originalSkip = process.env.MAIR_SKIP_DOWNLOAD_DATA

  beforeEach(() => {
    vi.clearAllMocks()
    delete process.env.MAIR_SKIP_DOWNLOAD_DATA
  })

  afterEach(() => {
    if (originalSkip !== undefined) {
      process.env.MAIR_SKIP_DOWNLOAD_DATA = originalSkip
    } else {
      delete process.env.MAIR_SKIP_DOWNLOAD_DATA
    }
  })

  describe('downloadFile', () => {
    it('should download file successfully with status 200', async () => {
      const mockHttpClient = createMockHttpClient(200)
      const mockFs = createMockFileSystem()
      const source = {
        data: 'https://example.com/file.csv',
        downloadPath: './test.csv',
      }

      await expect(
        downloadFile(source, mockHttpClient, mockFs),
      ).resolves.toBeUndefined()

      expect(mockHttpClient.get).toHaveBeenCalledWith(
        source.data,
        expect.any(Function),
      )
      expect(mockFs.createWriteStream).toHaveBeenCalledWith(source.downloadPath)
      expect(mockFs._mockStream.close).toHaveBeenCalled()
    })

    it('should reject with HTTP error for non-200 status codes', async () => {
      const mockHttpClient = createMockHttpClient(404)
      const mockFs = createMockFileSystem()
      const source = {
        data: 'https://example.com/notfound.csv',
        downloadPath: './test.csv',
      }

      await expect(
        downloadFile(source, mockHttpClient, mockFs),
      ).rejects.toThrow(
        'Failed to download https://example.com/notfound.csv: HTTP 404',
      )

      expect(mockFs.unlink).toHaveBeenCalledWith(
        source.downloadPath,
        expect.any(Function),
      )
      expect(mockFs._mockStream.close).toHaveBeenCalled()
    })

    it('should reject with HTTP error for 500 status codes', async () => {
      const mockHttpClient = createMockHttpClient(500)
      const mockFs = createMockFileSystem()
      const source = {
        data: 'https://example.com/error.csv',
        downloadPath: './test.csv',
      }

      await expect(
        downloadFile(source, mockHttpClient, mockFs),
      ).rejects.toThrow(
        'Failed to download https://example.com/error.csv: HTTP 500',
      )
    })

    it('should reject on network error', async () => {
      const mockHttpClient = createMockHttpClient(200, true)
      const mockFs = createMockFileSystem()
      const source = {
        data: 'https://example.com/file.csv',
        downloadPath: './test.csv',
      }

      await expect(
        downloadFile(source, mockHttpClient, mockFs),
      ).rejects.toThrow(
        'Failed to download https://example.com/file.csv: Network error',
      )

      expect(mockFs.unlink).toHaveBeenCalledWith(
        source.downloadPath,
        expect.any(Function),
      )
    })

    it('should reject on file write error', async () => {
      const mockHttpClient = createMockHttpClient(200)
      const mockFs = createMockFileSystem(true)
      const source = {
        data: 'https://example.com/file.csv',
        downloadPath: './test.csv',
      }

      await expect(
        downloadFile(source, mockHttpClient, mockFs),
      ).rejects.toThrow('Failed to write ./test.csv: Disk full')
    })
  })

  describe('downloadAllFiles', () => {
    it('should skip download for files listed in MAIR_SKIP_DOWNLOAD_DATA', async () => {
      process.env.MAIR_SKIP_DOWNLOAD_DATA = '1.csv'

      const mockHttpClient = createMockHttpClient(200)
      const mockFs = createMockFileSystem()
      const testSources = [
        { data: 'https://example.com/1.csv', downloadPath: './data/1.csv' },
        { data: 'https://example.com/2.csv', downloadPath: './data/2.csv' },
      ]

      await downloadAllFiles(testSources, mockHttpClient, mockFs)

      expect(mockHttpClient.get).toHaveBeenCalledTimes(1)
      expect(mockHttpClient.get).toHaveBeenCalledWith(
        'https://example.com/2.csv',
        expect.any(Function),
      )
    })

    it('should skip multiple files listed in MAIR_SKIP_DOWNLOAD_DATA', async () => {
      process.env.MAIR_SKIP_DOWNLOAD_DATA = '1.csv, 2.csv'

      const mockHttpClient = createMockHttpClient(200)
      const mockFs = createMockFileSystem()
      const testSources = [
        { data: 'https://example.com/1.csv', downloadPath: './data/1.csv' },
        { data: 'https://example.com/2.csv', downloadPath: './data/2.csv' },
      ]

      await downloadAllFiles(testSources, mockHttpClient, mockFs)

      expect(mockHttpClient.get).not.toHaveBeenCalled()
    })

    it('should download all sources when MAIR_SKIP_DOWNLOAD_DATA is not set', async () => {
      const mockHttpClient = createMockHttpClient(200)
      const testSources = [
        { data: 'https://example.com/1.csv', downloadPath: './data/1.csv' },
        { data: 'https://example.com/2.csv', downloadPath: './data/2.csv' },
      ]

      const mockFs = createMockFileSystem()

      await downloadAllFiles(testSources, mockHttpClient, mockFs)

      expect(mockHttpClient.get).toHaveBeenCalledTimes(2)
    })

    it('should filter out deactivated sources', async () => {
      const mockHttpClient = createMockHttpClient(200)
      const mockFs = createMockFileSystem()

      const testSources = [
        { data: 'https://example.com/1.csv', downloadPath: './data/1.csv' },
        {
          data: 'https://example.com/2.csv',
          downloadPath: './data/2.csv',
          deactivatedBecauseOfDownloadBug: 'some reason',
        },
        { data: 'https://example.com/3.csv', downloadPath: './data/3.csv' },
      ]

      await downloadAllFiles(testSources, mockHttpClient, mockFs)

      expect(mockHttpClient.get).toHaveBeenCalledTimes(2)
      expect(mockHttpClient.get).toHaveBeenCalledWith(
        'https://example.com/1.csv',
        expect.any(Function),
      )
      expect(mockHttpClient.get).toHaveBeenCalledWith(
        'https://example.com/3.csv',
        expect.any(Function),
      )
    })

    it('should restore backup when download fails and local file exists', async () => {
      const mockHttpClient = createMockHttpClient(404)
      const mockFs = {
        createWriteStream: vi.fn(() => createMockWriteStream()),
        unlink: vi.fn((path, callback) => callback()),
        existsSync: vi.fn(() => true),
        copyFileSync: vi.fn(),

        unlinkSync: vi.fn(),
      }

      const testSources = [
        {
          data: 'https://example.com/fail.csv',
          downloadPath: './data/fail.csv',
        },
      ]

      await downloadAllFiles(testSources, mockHttpClient, mockFs)

      expect(mockFs.copyFileSync).toHaveBeenCalledWith(
        './data/fail.csv',
        './data/fail.csv.bak',
      )
      expect(mockFs.copyFileSync).toHaveBeenCalledWith(
        './data/fail.csv.bak',
        './data/fail.csv',
      )
    })

    it('should throw when download fails and no local file exists', async () => {
      const mockHttpClient = createMockHttpClient(404)
      const mockFs = {
        createWriteStream: vi.fn(() => createMockWriteStream()),
        unlink: vi.fn((path, callback) => callback()),
        existsSync: vi.fn(() => false),
        copyFileSync: vi.fn(),

        unlinkSync: vi.fn(),
      }

      const testSources = [
        {
          data: 'https://example.com/fail.csv',
          downloadPath: './data/fail.csv',
        },
      ]

      await expect(
        downloadAllFiles(testSources, mockHttpClient, mockFs),
      ).rejects.toThrow('HTTP 404')
    })

    it('should clean up backup file after successful download', async () => {
      const mockHttpClient = createMockHttpClient(200)
      const existsSyncMock = vi
        .fn()
        .mockReturnValueOnce(true)
        .mockReturnValueOnce(true)
      const mockFs = {
        createWriteStream: vi.fn(() => createMockWriteStream()),
        unlink: vi.fn((path, callback) => callback()),
        existsSync: existsSyncMock,
        copyFileSync: vi.fn(),
        unlinkSync: vi.fn(),
      }

      const testSources = [
        { data: 'https://example.com/1.csv', downloadPath: './data/1.csv' },
      ]

      await downloadAllFiles(testSources, mockHttpClient, mockFs)

      expect(mockFs.unlinkSync).toHaveBeenCalledWith('./data/1.csv.bak')
    })

    it('should handle empty sources array', async () => {
      const mockHttpClient = createMockHttpClient(200)
      const mockFs = createMockFileSystem()

      await downloadAllFiles([], mockHttpClient, mockFs)

      expect(mockHttpClient.get).not.toHaveBeenCalled()
    })

    it('should handle all sources deactivated', async () => {
      const mockHttpClient = createMockHttpClient(200)
      const mockFs = createMockFileSystem()

      const testSources = [
        {
          data: 'https://example.com/1.csv',
          downloadPath: './data/1.csv',
          deactivatedBecauseOfDownloadBug: 'reason 1',
        },
        {
          data: 'https://example.com/2.csv',
          downloadPath: './data/2.csv',
          deactivatedBecauseOfDownloadBug: 'reason 2',
        },
      ]

      await downloadAllFiles(testSources, mockHttpClient, mockFs)

      expect(mockHttpClient.get).not.toHaveBeenCalled()
    })
  })
})
