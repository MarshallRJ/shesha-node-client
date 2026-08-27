import axios, { AxiosInstance } from 'axios';
import https from 'https';
import {
  StoredFileDto,
  ListStoredFilesInput,
  DownloadedFile,
} from '../types/storedFiles';
import { GetAllResult, GetAllResponse } from '../types/entities';

// The StoredFile entity is exposed through the generic Entities API.
const STORED_FILE_ENTITY_TYPE = 'Shesha.Domain.StoredFile';

export class StoredFileService {
  private readonly http: AxiosInstance;

  constructor(baseUrl: string, accessToken: string) {
    this.http = axios.create({
      baseURL: baseUrl,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      httpsAgent: new https.Agent({
        rejectUnauthorized: false,
      }),
    });
  }

  /** Returns a page of stored files from the stored file list. */
  async list(input: ListStoredFilesInput = {}): Promise<GetAllResult<StoredFileDto>> {
    const response = await this.http.get<GetAllResponse<StoredFileDto>>(
      '/api/services/app/Entities/GetAll',
      { params: { entityType: STORED_FILE_ENTITY_TYPE, ...input } }
    );

    const body = response.data;
    if (!body.success) {
      throw new Error(`StoredFile list failed: ${JSON.stringify(body.error)}`);
    }

    return body.result;
  }

  /** Downloads the binary content of a stored file by id. */
  async download(id: string): Promise<DownloadedFile> {
    const response = await this.http.get<ArrayBuffer>('/api/StoredFile/Download', {
      params: { id },
      responseType: 'arraybuffer',
    });

    const data = Buffer.from(response.data);
    const disposition = response.headers['content-disposition'] as string | undefined;
    const contentType = (response.headers['content-type'] as string | undefined) ?? 'application/octet-stream';

    return {
      id,
      fileName: parseFileName(disposition) ?? id,
      contentType,
      size: data.length,
      data,
    };
  }
}

/** Extracts the filename from a Content-Disposition header. */
function parseFileName(disposition?: string): string | undefined {
  if (!disposition) return undefined;

  // Prefer RFC 5987 filename* (URL-encoded, possibly with charset prefix).
  const extended = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(disposition);
  if (extended) {
    try {
      return decodeURIComponent(extended[1].trim().replace(/^"|"$/g, ''));
    } catch {
      /* fall through to plain filename */
    }
  }

  const plain = /filename="?([^";]+)"?/i.exec(disposition);
  return plain ? plain[1].trim() : undefined;
}
