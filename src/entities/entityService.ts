import axios, { AxiosInstance } from 'axios';
import { GetAllInput, GetAllResult, GetAllResponse, GetInput, GetResponse } from '../types/entities';
import https from 'https';

export class EntityService {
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

  async getAll<T = Record<string, unknown>>(input: GetAllInput): Promise<GetAllResult<T>> {
    const response = await this.http.get<GetAllResponse<T>>(
      '/api/services/app/Entities/GetAll',
      { params: input }
    );

    const body = response.data;
    if (!body.success) {
      throw new Error(`GetAll failed: ${JSON.stringify(body.error)}`);
    }

    return body.result;
  }

  async get<T = Record<string, unknown>>(input: GetInput): Promise<T> {
    const response = await this.http.get<GetResponse<T>>(
      '/api/services/app/Entities/Get',
      { params: input }
    );

    const body = response.data;
    if (!body.success) {
      throw new Error(`Get failed: ${JSON.stringify(body.error)}`);
    }

    return body.result;
  }
}
