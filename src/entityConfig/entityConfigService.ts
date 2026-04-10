import axios, { AxiosInstance } from 'axios';
import { SyncClientApiInput, SyncClientApiResponse } from '../types/entityConfig';
import https from 'https';

export class EntityConfigService {
  private readonly http: AxiosInstance;

  constructor(baseUrl: string, accessToken: string) {
    this.http = axios.create({
      baseURL: baseUrl,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      httpsAgent: new https.Agent({
        rejectUnauthorized: false
      })
    });
  }

  async syncClientApi(input: SyncClientApiInput): Promise<unknown> {
    const response = await this.http.post<SyncClientApiResponse>(
      '/api/services/app/EntityConfig/SyncClientApi',
      input
    );

    const body = response.data;
    if (!body.success) {
      throw new Error(`SyncClientApi failed: ${JSON.stringify(body.error)}`);
    }

    return body.result;
  }
}
