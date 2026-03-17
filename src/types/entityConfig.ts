export interface SyncClientApiEntityDto {
  accessor: string;
  md5: string;
  modificationTime: string;
}

export interface SyncClientApiModuleDto {
  accessor: string | null;
  entities: SyncClientApiEntityDto[];
}

export interface SyncClientApiInput {
  modules: SyncClientApiModuleDto[];
}

export interface SyncClientApiResponse {
  result: unknown;
  targetUrl: string | null;
  success: boolean;
  error: unknown | null;
  unAuthorizedRequest: boolean;
}
