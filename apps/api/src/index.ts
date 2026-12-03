import 'dotenv/config';
import express, { type Express, type Request, type Response } from 'express';
import morgan from 'morgan';
import type { HealthResponse } from '@footyprophet/shared';
import { syncFixtures } from './jobs/syncFixtures';
import roundsRouter from './routes/rounds';

const app: Express = express();
app.use(morgan('tiny'));
app.use(express.json());

app.get('/api/health', (_req: Request, res: Response<HealthResponse>) => {
  res.json({ ok: true });
});

app.use('/api', roundsRouter);

app.post('/api/jobs/sync-fixtures', async (req: Request, res: Response) => {
  const secret = process.env.JOB_SECRET;
  if (!secret || req.headers['x-job-secret'] !== secret) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const result = await syncFixtures();
  res.json({ ok: true, ...result });
});

const port = Number(process.env.PORT) || 3001;
app.listen(port, () => {
  console.log(`Running on PORT ${port}`);
});
