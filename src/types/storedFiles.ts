export interface StoredFileDto {
  id: string;
  fileName?: string;
  fileType?: string;
  size?: number;
  [key: string]: unknown;
}

export interface ListStoredFilesInput {
  filter?: string;
  quickSearch?: string;
  sorting?: string;
  skipCount?: number;
  maxResultCount?: number;
}

export interface DownloadedFile {
  id: string;
  fileName: string;
  contentType: string;
  size: number;
  data: Buffer;
}
