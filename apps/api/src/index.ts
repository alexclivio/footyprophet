import 'dotenv/config';
import express, {type Express, type Request, type Response} from 'express';
import type { HealthResponse } from '@pronostico/shared';

console.log(process.env.PORT);

const app: Express = express();

app.get('/api/health', (_req: Request, res: Response<HealthResponse>) => {
  res.json({ok: true})
})

const port = Number(process.env.PORT) || 3001;

app.listen(port, () => {
  console.log(`Running on PORT ${port}`)
})