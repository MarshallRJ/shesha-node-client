/**
 * Types for Shesha.Domain.EntityProperty — the entity-config METADATA row that
 * describes a property, not a data value on the entity itself.
 *
 * Mutating one of these fires `EntityChangedEventData<EntityProperty>`, which
 * `SchemaContainer.HandleEvent` handles by evicting that entity's cached GraphQL
 * schema. That eviction is what makes the schema get rebuilt — and each rebuild
 * pins a fresh Windsor DI scope.
 */

/** Matches Shesha.DynamicEntities.Dtos.EntityPropertyDto */
export interface EntityPropertyDto {
  id: string;
  entityConfigName?: string | null;
  name?: string | null;
  label?: string | null;
  description?: string | null;
  dataType?: string | null;
  dataFormat?: string | null;
  entityType?: string | null;
  referenceListName?: string | null;
  referenceListNamespace?: string | null;
  source?: number | null;
  properties?: EntityPropertyDto[];
  itemsType?: EntityPropertyDto | null;
  suppress?: boolean;
  /** Anything else the server round-trips; preserved on update. */
  [key: string]: unknown;
}

export interface ShesaEnvelope<T> {
  result: T;
  targetUrl: string | null;
  success: boolean;
  error: unknown | null;
  unAuthorizedRequest: boolean;
}

export interface FindPropertyInput {
  /** EntityConfig.ClassName, e.g. "Person" */
  className: string;
  /** EntityProperty.Name, e.g. "mobileNumber2" */
  propertyName: string;
}
