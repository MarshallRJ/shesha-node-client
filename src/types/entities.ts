export interface GetAllInput {
  entityType: string;
  properties?: string;
  filter?: string;
  quickSearch?: string;
  specifications?: string[];
  sorting?: string;
  skipCount?: number;
  maxResultCount?: number;
}

export interface GetAllResult<T = Record<string, unknown>> {
  items: T[];
  totalCount: number;
}

export interface GetAllResponse<T = Record<string, unknown>> {
  result: GetAllResult<T>;
  targetUrl: string | null;
  success: boolean;
  error: unknown | null;
  unAuthorizedRequest: boolean;
}
