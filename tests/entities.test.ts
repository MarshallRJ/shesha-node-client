import { AuthService } from '../src/auth/authService';
import { EntityService } from '../src/entities/entityService';
import config from './config.json';

const ENTITY_TYPE = 'Shesha.Core.Person';
const BATCH_SIZE = 50;

describe('EntityService integration tests', () => {
  test('get all Shesha.Core.Person in batches of 500', async () => {
    const authService = new AuthService(config.baseUrl);
    const { accessToken } = await authService.login({
      userNameOrEmailAddress: config.username,
      password: config.password,
    });

    const entityService = new EntityService(config.baseUrl, accessToken);

    const runFetch = async (run: number) => {
      let skipCount = 0;
      let totalFetched = 0;
      let totalCount: number | null = null;
      let batchNumber = 0;

      do {
        batchNumber++;
        const result = await entityService.getAll({
          entityType: ENTITY_TYPE,
          skipCount,
          maxResultCount: BATCH_SIZE,
        });

        if (totalCount === null) {
          totalCount = result.totalCount;
          console.log(`[Run ${run}/5] Total ${ENTITY_TYPE} records: ${totalCount}`);
        }

        expect(result.items).toBeDefined();
        expect(Array.isArray(result.items)).toBe(true);

        totalFetched += result.items.length;
        console.log(`[Run ${run}/5] Batch ${batchNumber}: fetched ${result.items.length} records (${totalFetched}/${totalCount})`);

        skipCount += BATCH_SIZE;
      } while (totalFetched < (totalCount ?? 0));

      expect(totalFetched).toBe(totalCount);
      console.log(`[Run ${run}/5] Done — fetched all ${totalFetched} ${ENTITY_TYPE} records in ${batchNumber} batch(es)`);
    };

    await Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(run => runFetch(run)));
  }, 300000);
});
