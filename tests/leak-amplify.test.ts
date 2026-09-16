/**
 * GraphQL schema-cache scope-capture leak — AMPLIFICATION test.
 *
 * WHAT THIS EXERCISES
 * -------------------
 * Shesha's SchemaContainer is an ISingletonDependency that captures an
 * IServiceProvider at construction — normally a *request-scoped*
 * ScopedWindsorServiceProvider. It hands that provider to every EntitySchema it
 * builds, and EntityQuery<T,TId>'s "{name}List" resolver closes over it, calling
 * `serviceProvider.GetRequiredService<IUnitOfWorkManager>()` on EVERY execution.
 * Windsor tracks each resolution in that dead scope's `_resolvedInstances`, which
 * is never released.
 *
 * Two growth vectors, both driven here:
 *
 *   1. PER QUERY   — each Entities/GetAll adds ~3 objects (UnitOfWorkManager,
 *                    AsyncLocalCurrentUnitOfWorkProvider, Log4NetLogger) to the
 *                    already-pinned scope.
 *   2. PER REBUILD — changing an EntityProperty METADATA row fires
 *                    EntityChangedEventData<EntityProperty>; SchemaContainer
 *                    evicts that schema; the next query rebuilds it and pins a
 *                    BRAND NEW scope. This is the amplifier.
 *
 * IMPORTANT: vector 2 needs the EntityProperty *metadata* row (the config that
 * describes Person.mobileNumber2), NOT a mobileNumber2 value on a Person record.
 * Editing Person data does not touch the schema cache at all.
 *
 * SAFETY
 * ------
 * This mutates entity-configuration metadata. Run it against a LOCAL or TEST
 * instance only — never prod. The original Label is captured up front and
 * restored in afterAll, including when the test fails.
 *
 * MEASURING
 * ---------
 * The leak is server-side and invisible to this client. Take a dump before and
 * after, then compare (see docs/incidents/2026-09-15-... in pd-projectmanagement):
 *
 *   dotnet-dump collect -p <pid> -o before.dmp
 *   npm run test:leak:amplify
 *   dotnet-dump collect -p <pid> -o after.dmp
 *
 * In `dotnet-dump analyze`, expect these to CLIMB:
 *   dumpheap -stat -type Shesha.GraphQL.Provider.Queries.EntityQuery   <- per rebuild
 *   dumpheap -stat -type Abp.Domain.Uow.UnitOfWorkManager              <- per query
 *   dumpheap -stat -type Log4NetLogger
 *   dumpheap -stat -type GraphQL.Types.FieldType
 *   MsLifetimeScope -> _resolvedInstances -> _size
 * and this to stay FLAT (proves the request-scope release fix still holds):
 *   dumpheap -stat -type Castle.MicroKernel.Burden
 */

import { AuthService } from '../src/auth/authService';
import { EntityService } from '../src/entities/entityService';
import { EntityPropertyService } from '../src/entityProperty/entityPropertyService';
import { EntityPropertyDto } from '../src/types/entityProperty';
import config from './config.json';

// --- Target -----------------------------------------------------------------
const ENTITY_TYPE = 'Shesha.Core.Person';   // queried via Entities/GetAll
const CLASS_NAME = 'Person';                // EntityConfig.ClassName for the metadata lookup
const PROPERTY_NAME = 'mobileNumber2';      // EntityProperty.Name to churn

// --- Shape (override via env) -----------------------------------------------
const LOOP_COUNT = Number(process.env.LOOP_COUNT ?? 50);        // schema evictions
const QUERIES_PER_LOOP = Number(process.env.QUERIES_PER_LOOP ?? 20);
const PARALLEL = Number(process.env.PARALLEL ?? 10);
const BATCH_SIZE = Number(process.env.BATCH_SIZE ?? 50);

const HIDE_CURSOR = '\x1b[?25l';
const SHOW_CURSOR = '\x1b[?25h';

/** Random 10-digit number, as a string (never leading-zero stripped). */
const randomTenDigits = (): string =>
  String(Math.floor(1_000_000_000 + Math.random() * 9_000_000_000));

describe('GraphQL schema-cache scope-capture leak — amplification', () => {
  let originalProperty: EntityPropertyDto | null = null;
  let propertyService: EntityPropertyService | null = null;

  afterAll(async () => {
    process.stdout.write(SHOW_CURSOR);

    // Always put the metadata back, even if the test threw.
    if (propertyService && originalProperty) {
      try {
        await propertyService.update(originalProperty);
        console.log(
          `\n[restore] ${CLASS_NAME}.${PROPERTY_NAME} label restored to ` +
            `${JSON.stringify(originalProperty.label ?? null)}`,
        );
      } catch (err) {
        console.error(
          `\n[restore] FAILED to restore ${CLASS_NAME}.${PROPERTY_NAME}. ` +
            `Original label was ${JSON.stringify(originalProperty.label ?? null)} ` +
            `(id ${originalProperty.id}). Fix this manually.`,
          err,
        );
      }
    }
  });

  test(
    `churn ${CLASS_NAME}.${PROPERTY_NAME} metadata + hammer GetAll to force schema rebuilds`,
    async () => {
      const authService = new AuthService(config.baseUrl);
      const { accessToken } = await authService.login({
        userNameOrEmailAddress: config.username,
        password: config.password,
      });

      const entityService = new EntityService(config.baseUrl, accessToken);
      propertyService = new EntityPropertyService(config.baseUrl, accessToken);

      // 1. Find the metadata row and snapshot it so we can restore later.
      const found = await propertyService.find({
        className: CLASS_NAME,
        propertyName: PROPERTY_NAME,
      });
      originalProperty = await propertyService.get(found.id);

      console.log(
        `\nTarget: ${CLASS_NAME}.${PROPERTY_NAME}  (EntityProperty id ${originalProperty.id})\n` +
          `Original label: ${JSON.stringify(originalProperty.label ?? null)}\n` +
          `Plan: ${LOOP_COUNT} evictions x ${QUERIES_PER_LOOP} GetAll ` +
          `(${PARALLEL} parallel, ${BATCH_SIZE}/page)\n` +
          `Expected server-side growth: ~${LOOP_COUNT} new EntityQuery<Person,Guid> ` +
          `+ ~${LOOP_COUNT * QUERIES_PER_LOOP * 3} tracked instances\n`,
      );

      process.stdout.write(HIDE_CURSOR);

      let queriesRun = 0;
      let queryErrors = 0;
      const started = Date.now();

      const runQuery = async () => {
        try {
          await entityService.getAll({
            entityType: ENTITY_TYPE,
            skipCount: 0,
            maxResultCount: BATCH_SIZE,
          });
        } catch {
          queryErrors++;
        } finally {
          queriesRun++;
        }
      };

      for (let loop = 1; loop <= LOOP_COUNT; loop++) {
        // 2. AMPLIFIER: mutate the metadata -> evicts the cached `person` schema.
        const label = randomTenDigits();
        await propertyService.setLabel(originalProperty.id, label);

        // 3. Rebuild + hammer. The first query after eviction rebuilds the schema
        //    and pins a fresh scope; the rest grow that scope's tracking list.
        for (let batch = 0; batch < QUERIES_PER_LOOP; batch += PARALLEL) {
          const n = Math.min(PARALLEL, QUERIES_PER_LOOP - batch);
          await Promise.all(Array.from({ length: n }, runQuery));
        }

        const elapsed = ((Date.now() - started) / 1000).toFixed(0);
        const barLen = 30;
        const filled = Math.floor((loop / LOOP_COUNT) * barLen);
        const bar = '█'.repeat(filled) + '░'.repeat(barLen - filled);
        process.stdout.write(
          `\r${bar} ${((loop / LOOP_COUNT) * 100).toFixed(1)}% | ` +
            `evictions ${loop}/${LOOP_COUNT} | queries ${queriesRun} | ` +
            `errors ${queryErrors} | label ${label} | ${elapsed}s   `,
        );
      }

      process.stdout.write(SHOW_CURSOR + '\n');
      console.log(
        `\nDone. ${LOOP_COUNT} schema evictions, ${queriesRun} GetAll calls, ` +
          `${queryErrors} errors.\n` +
          `Now take the second dump and compare EntityQuery / UnitOfWorkManager / ` +
          `Log4NetLogger counts and MsLifetimeScope._resolvedInstances._size.\n`,
      );

      // The point of the test is the dump diff, not an assertion — but a run where
      // every query failed proves nothing, so guard against a silent no-op.
      expect(queriesRun).toBe(LOOP_COUNT * QUERIES_PER_LOOP);
      expect(queryErrors).toBeLessThan(queriesRun);
    },
    1000 * 60 * 60, // 1h
  );
});
