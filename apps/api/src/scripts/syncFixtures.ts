import 'dotenv/config';
import { syncFixtures } from '../jobs/syncFixtures';

const result = await syncFixtures();
console.log(`Synced ${result.teams} teams and ${result.matches} matches`);
