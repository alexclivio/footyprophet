import 'dotenv/config';
import { scoreResults } from '../jobs/scoreResults';

const result = await scoreResults();
console.log(`Scored ${result.scored} matches, voided ${result.voided} cancelled matches`);
process.exit(0);
