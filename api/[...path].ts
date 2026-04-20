import { google } from 'googleapis';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import { v2 as cloudinary } from 'cloudinary';
import dotenv from 'dotenv';

dotenv.config({ path: '.env' });

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const upload = multer({ storage: multer.memoryStorage() });

const SPREADSHEET_ID = process.env.GOOGLESHEETS_SPREADSHEET_ID;

async function getGoogleSheet() {
  const auth = new google.auth.GoogleAuth({
    credentials: {
      client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      private_key: process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
    },
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  const gsapi = google.sheets({ version: 'v4', auth });
  return gsapi;
}

async function getData(range: string) {
  const gsapi = await getGoogleSheet();
  const response = await gsapi.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range,
  });
  return response.data.values || [];
}

async function updateData(range: string, values: any[][]) {
  const gsapi = await getGoogleSheet();
  await gsapi.spreadsheets.values.update({
    spreadsheetId: SPREADSHEET_ID,
    range,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values },
  });
}

export default async function handler(req: any, res: any) {
  const path = req.url || '/';
  const method = req.method;

  try {
    if (path === '/health-check' && method === 'GET') {
      return res.json({ status: 'ok', timestamp: new Date().toISOString() });
    }

    if (path === '/exchange-rate' && method === 'GET') {
      const data = await getData('Config!A2:B10');
      const rate = data.find((row: any) => row[0] === 'DOLAR');
      return res.json({ rate: rate ? parseFloat(rate[1]) : 20 });
    }

    if (path === '/customers' && method === 'GET') {
      const data = await getData('Clientes!A2:H');
      const customers = data.slice(1).map((row: any, i: number) => ({
        id: i + 1,
        name: row[0] || '',
        phone: row[1] || '',
        email: row[2] || '',
        address: row[3] || '',
        sneakerSize: row[4] || '',
        totalPurchases: parseFloat(row[5]) || 0,
        lastPurchase: row[6] || '',
        notes: row[7] || '',
      }));
      return res.json(customers);
    }

    if (path === '/products' && method === 'GET') {
      const data = await getData('Inventario!A2:J');
      const products = data.map((row: any, i: number) => ({
        id: i + 1,
        name: row[0] || '',
        brand: row[1] || '',
        model: row[2] || '',
        colorway: row[3] || '',
        size: parseFloat(row[4]) || 0,
        price: parseFloat(row[5]) || 0,
        cost: parseFloat(row[6]) || 0,
        stock: parseInt(row[7]) || 0,
        sku: row[8] || '',
        image: row[9] || '',
      }));
      return res.json(products);
    }

    if (path === '/products' && method === 'POST') {
      const { name, brand, model, colorway, size, price, cost, stock, sku, image } = req.body;
      const data = await getData('Inventario!A2:J');
      const newRow = [name, brand, model, colorway, size, price, cost, stock, sku, image];
      await updateData('Inventario!A' + (data.length + 2), [newRow]);
      return res.json({ status: 'ok' });
    }

    if (path.startsWith('/products/') && method === 'PUT') {
      const id = path.split('/')[2];
      const { name, brand, model, colorway, size, price, cost, stock, sku, image } = req.body;
      const data = await getData('Inventario!A2:J');
      const newRow = [name, brand, model, colorway, size, price, cost, stock, sku, image];
      await updateData('Inventario!' + String.fromCharCode(64 + 10) + (parseInt(id) + 1), [newRow]);
      return res.json({ status: 'ok' });
    }

    if (path === '/orders' && method === 'POST') {
      const { customerId, items, total } = req.body;
      const now = new Date().toLocaleString('es-MX');
      const data = await getData('Ventas!A2:F');
      for (const item of items) {
        await updateData('Ventas!A' + (data.length + 2), [
          now,
          customerId,
          item.name,
          item.quantity,
          item.price,
          total,
        ]);
      }
      return res.json({ status: 'ok' });
    }

    if (path === '/upload' && method === 'POST') {
      const result = await cloudinary.uploader.upload(req.body.image, {
        folder: 'sneakerguy',
      });
      return res.json({ url: result.secure_url });
    }

    return res.status(404).json({ error: 'Not found' });
  } catch (error: any) {
    console.error('[API Error]', error.message);
    return res.status(500).json({ error: error.message });
  }
}