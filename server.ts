import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  type BakerySyncPayload,
  getOrCreateUser,
  loadBakeryStateForUser,
  syncBakeryStateForUser,
  updateSheetMetadataForUser,
} from './src/db/bakeryRepository.ts';
import { type AuthRequest, requireAuth } from './src/middleware/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env['PORT'] ?? 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/bakery/state', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName =
        typeof req.user!.name === 'string' ? req.user!.name : undefined;
      const user = await getOrCreateUser(uid, email, displayName);
      const data = await loadBakeryStateForUser(user.id);
      res.json(data);
    } catch (error: unknown) {
      console.error('GET /api/bakery/state error:', error);
      const message =
        error instanceof Error
          ? error.message
          : 'Erro ao consultar banco de dados.';
      res.status(500).json({ error: message });
    }
  });

  app.put('/api/bakery/sync', requireAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body as Partial<BakerySyncPayload> | null;
      if (
        !body ||
        !Array.isArray(body.products) ||
        !Array.isArray(body.sales) ||
        !Array.isArray(body.movements) ||
        !Array.isArray(body.tables) ||
        !Array.isArray(body.orders) ||
        !Array.isArray(body.tickets) ||
        !body.settings ||
        typeof body.settings !== 'object'
      ) {
        res.status(400).json({ error: 'Dados inválidos para sincronização.' });
        return;
      }

      const maxRows = 5000;
      if (
        body.products.length > maxRows ||
        body.sales.length > maxRows ||
        body.movements.length > maxRows ||
        body.tables.length > 500 ||
        body.orders.length > maxRows ||
        body.tickets.length > 1000
      ) {
        res.status(413).json({ error: 'Limite de registros excedido para sincronização.' });
        return;
      }

      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName =
        typeof req.user!.name === 'string' ? req.user!.name : undefined;
      const user = await getOrCreateUser(uid, email, displayName);

      const result = await syncBakeryStateForUser(user.id, {
        products: body.products,
        sales: body.sales,
        movements: body.movements,
        tables: body.tables,
        orders: body.orders,
        tickets: body.tickets,
        settings: body.settings,
        nextSaleNumber:
          typeof body.nextSaleNumber === 'number' ? body.nextSaleNumber : 104,
        nextOrderNumber:
          typeof body.nextOrderNumber === 'number' ? body.nextOrderNumber : 203,
        nextTicketNumber:
          typeof body.nextTicketNumber === 'number' ? body.nextTicketNumber : 1,
      });

      res.json(result);
    } catch (error: unknown) {
      console.error('PUT /api/bakery/sync error:', error);
      const message =
        error instanceof Error
          ? error.message
          : 'Erro ao sincronizar com banco de dados.';
      res.status(500).json({ error: message });
    }
  });

  app.patch('/api/bakery/sheet-meta', requireAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        googleSheetId?: string | null;
        googleSheetTitle?: string | null;
        googleSheetUrl?: string | null;
        lastSheetSyncAt?: string | null;
      } | null;

      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Metadados inválidos.' });
        return;
      }

      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName =
        typeof req.user!.name === 'string' ? req.user!.name : undefined;
      const user = await getOrCreateUser(uid, email, displayName);

      const sheetId =
        typeof body.googleSheetId === 'string' && /^[a-zA-Z0-9_-]{10,120}$/.test(body.googleSheetId)
          ? body.googleSheetId
          : body.googleSheetId === null
          ? null
          : null;

      await updateSheetMetadataForUser(user.id, {
        googleSheetId: sheetId,
        googleSheetTitle:
          typeof body.googleSheetTitle === 'string'
            ? body.googleSheetTitle.slice(0, 200)
            : null,
        googleSheetUrl:
          typeof body.googleSheetUrl === 'string' ? body.googleSheetUrl.slice(0, 400) : null,
        ...(body.lastSheetSyncAt !== undefined
          ? { lastSheetSyncAt: body.lastSheetSyncAt }
          : {}),
      });

      res.json({ ok: true });
    } catch (error: unknown) {
      console.error('PATCH /api/bakery/sheet-meta error:', error);
      const message =
        error instanceof Error ? error.message : 'Erro ao atualizar vínculo da planilha.';
      res.status(500).json({ error: message });
    }
  });

  if (isProduction) {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
