import axios, { AxiosInstance } from 'axios';
import https from 'https';
import {
  EntityPropertyDto,
  FindPropertyInput,
  ShesaEnvelope,
} from '../types/entityProperty';

const ENTITY_PROPERTY_TYPE = 'Shesha.Framework.EntityProperty';

/**
 * Reads and writes entity-config property METADATA (Shesha.Domain.EntityProperty).
 *
 * Writing one evicts the owning entity's cached GraphQL schema via
 * SchemaContainer.HandleEvent -> Cache.Remove(...). Used by the leak-amplification
 * test to force schema rebuilds.
 *
 * WARNING: this mutates entity configuration. Run against a local/test instance only.
 */
export class EntityPropertyService {
  private readonly http: AxiosInstance;

  constructor(baseUrl: string, accessToken: string) {
    this.http = axios.create({
      baseURL: baseUrl,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      httpsAgent: new https.Agent({ rejectUnauthorized: false }),
    });
  }

  /**
   * Locate the EntityProperty metadata row for <className>.<propertyName>.
   * Uses the generic Entities/GetAll endpoint, which is always present.
   */
  async find(input: FindPropertyInput): Promise<EntityPropertyDto> {
    const filter = JSON.stringify({
      and: [
        { '==': [{ var: 'entityConfig.className' }, input.className] },
        { '==': [{ var: 'name' }, input.propertyName] },
      ],
    });

    const response = await this.http.get<
      ShesaEnvelope<{ items: EntityPropertyDto[]; totalCount: number }>
    >('/api/services/app/Entities/GetAll', {
      params: {
        entityType: ENTITY_PROPERTY_TYPE,
        filter,
        properties: 'id name label description',
        maxResultCount: 10,
        skipCount: 0,
      },
    });

    const body = response.data;
    if (!body.success) {
      throw new Error(`Find EntityProperty failed: ${JSON.stringify(body.error)}`);
    }

    const items = body.result?.items ?? [];
    if (items.length === 0) {
      throw new Error(
        `EntityProperty not found for ${input.className}.${input.propertyName}. ` +
          `Check the class name (EntityConfig.ClassName, e.g. "Person" not "Shesha.Core.Person") ` +
          `and that the property exists in the entity config.`,
      );
    }

    return items[0];
  }

  /** Fetch the full DTO so an update can round-trip every field. */
  async get(id: string): Promise<EntityPropertyDto> {
    const response = await this.http.get<ShesaEnvelope<EntityPropertyDto>>(
      '/api/services/app/EntityProperty/Get',
      { params: { Id: id } },
    );

    const body = response.data;
    if (!body.success) {
      throw new Error(`Get EntityProperty failed: ${JSON.stringify(body.error)}`);
    }
    return body.result;
  }

  /**
   * Update the property metadata. Tries the ABP app-service route first and falls
   * back to the dynamic CRUD route, so a route-convention difference between
   * Shesha versions doesn't break the test.
   */
  async update(dto: EntityPropertyDto): Promise<EntityPropertyDto> {
    const routes = [
      '/api/services/app/EntityProperty/Update',
      '/api/dynamic/Shesha/EntityProperty/Crud/Update',
    ];

    let lastError: unknown;
    for (const route of routes) {
      try {
        const response = await this.http.put<ShesaEnvelope<EntityPropertyDto>>(route, dto);
        const body = response.data;
        if (!body.success) {
          throw new Error(`Update failed at ${route}: ${JSON.stringify(body.error)}`);
        }
        return body.result;
      } catch (err) {
        const status = axios.isAxiosError(err) ? err.response?.status : undefined;
        // Only fall through on a routing miss; a real failure should surface.
        if (status === 404 || status === 405) {
          lastError = err;
          continue;
        }
        throw err;
      }
    }

    throw new Error(
      `No working EntityProperty update route. Tried:\n  ${routes.join('\n  ')}\n` +
        `Check your Swagger UI for the correct route and update entityPropertyService.ts. ` +
        `Last error: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
    );
  }

  /** Convenience: set only the Label, preserving every other field. */
  async setLabel(id: string, label: string): Promise<EntityPropertyDto> {
    const current = await this.get(id);
    return this.update({ ...current, label });
  }
}
