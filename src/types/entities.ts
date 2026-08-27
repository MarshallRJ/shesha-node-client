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

export interface GetInput {
  entityType: string;
  id: string;
  properties?: string;
}

export interface GetResponse<T = Record<string, unknown>> {
  result: T;
  targetUrl: string | null;
  success: boolean;
  error: unknown | null;
  unAuthorizedRequest: boolean;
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
