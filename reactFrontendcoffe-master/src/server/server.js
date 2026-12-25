import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { poolPromise, sql } from './db.js';
import { sendMail } from './mailer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.join(__dirname, 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const ALLOWED_STATUSES = ['новая', 'в работе', 'подтверждена'];
const ALLOWED_CATEGORIES = ['банкетное', 'постное', 'поминальное'];

app.use(cors({
  origin: (process.env.FRONTEND_ORIGIN || 'http://localhost:5173').split(','),
  credentials: false
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(uploadsDir));

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const name = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`;
    cb(null, name);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (/^image\//.test(file.mimetype)) cb(null, true);
    else cb(new Error('Разрешены только изображения'));
  }
});

function checkAdmin(req, res, next) {
  const pass = req.headers['x-admin-password'] || req.query.password;
  if (pass !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Неверный пароль администратора' });
  }
  next();
}

function toNullableString(v) {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
}
function toNullableInt(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}
function toNullableDate(v) {
  const s = toNullableString(v);
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : s;
}
function toNullableTime(v) {
  const s = toNullableString(v);
  if (!s) return null;
  return /^\d{2}:\d{2}(:\d{2})?$/.test(s) ? s : null;
}
function toBit(v) {
  return v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0;
}

app.get('/api/layouts', async (_req, res) => {
  try {
    const pool = await poolPromise;
    const result = await pool.request().query(`
      SELECT id, title, min_guests, max_guests, image_url, is_active
      FROM dbo.seating_layouts
      WHERE is_active = 1
      ORDER BY min_guests, id
    `);
    res.json({ data: result.recordset });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Не удалось загрузить схемы рассадки' });
  }
});

app.get('/api/menus', async (_req, res) => {
  try {
    const pool = await poolPromise;
    const result = await pool.request().query(`
      SELECT id, title, category, event_types, price_per_person, description, image_url, is_active
      FROM dbo.menus
      WHERE is_active = 1
      ORDER BY price_per_person, id
    `);
    res.json({ data: result.recordset });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Не удалось загрузить меню' });
  }
});

app.post('/api/booking-requests', async (req, res) => {
  try {
    const b = req.body || {};
    const clientName = toNullableString(b.client_name);
    const clientPhone = toNullableString(b.client_phone);

    if (!clientName || clientName.length < 2) {
      return res.status(400).json({ error: 'Укажите имя гостя' });
    }
    if (!clientPhone || clientPhone.length < 5) {
      return res.status(400).json({ error: 'Укажите корректный телефон' });
    }
    const guestsCount = toNullableInt(b.guests_count);
    if (!guestsCount || guestsCount <= 0) {
      return res.status(400).json({ error: 'Укажите количество гостей' });
    }

    const layoutId = toNullableInt(b.layout_id);
    const menuId = toNullableInt(b.menu_id);
    const pool = await poolPromise;

    let menu = null;
    let layout = null;

    if (menuId) {
      const m = await pool.request()
        .input('id', sql.Int, menuId)
        .query('SELECT id, title, price_per_person FROM dbo.menus WHERE id = @id');
      menu = m.recordset[0] || null;
    }
    if (layoutId) {
      const l = await pool.request()
        .input('id', sql.Int, layoutId)
        .query('SELECT id, title FROM dbo.seating_layouts WHERE id = @id');
      layout = l.recordset[0] || null;
    }

    const totalMenuPrice = menu ? Number(menu.price_per_person) * guestsCount : null;

    const insert = await pool.request()
      .input('event_type', sql.NVarChar(100), toNullableString(b.event_type))
      .input('custom_event', sql.NVarChar(500), toNullableString(b.custom_event))
      .input('guests_count', sql.Int, guestsCount)
      .input('layout_id', sql.Int, layout ? layout.id : null)
      .input('menu_id', sql.Int, menu ? menu.id : null)
      .input('total_menu_price', sql.Decimal(12, 2), totalMenuPrice)
      .input('need_church_help', sql.Bit, toBit(b.need_church_help))
      .input('event_date', sql.Date, toNullableDate(b.event_date))
      .input('event_time', sql.VarChar(8), toNullableTime(b.event_time))
      .input('client_name', sql.NVarChar(200), clientName)
      .input('client_phone', sql.NVarChar(50), clientPhone)
      .input('comment', sql.NVarChar(sql.MAX), toNullableString(b.comment))
      .query(`
        INSERT INTO dbo.booking_requests
          (event_type, custom_event, guests_count, layout_id, menu_id, total_menu_price,
           need_church_help, event_date, event_time, client_name, client_phone, comment)
        OUTPUT INSERTED.id, INSERTED.status, INSERTED.created_at, INSERTED.total_menu_price
        VALUES
          (@event_type, @custom_event, @guests_count, @layout_id, @menu_id, @total_menu_price,
           @need_church_help, @event_date, @event_time, @client_name, @client_phone, @comment)
      `);

    const created = insert.recordset[0];

    const lines = [
      `Новая заявка №${created.id}`,
      `Имя: ${clientName}`,
      `Телефон: ${clientPhone}`,
      `Гостей: ${guestsCount}`,
      `Событие: ${b.event_type || '—'}${b.custom_event ? ' / ' + b.custom_event : ''}`,
      `Схема рассадки: ${layout ? layout.title : 'не выбрана'}`,
      `Меню: ${menu ? menu.title : 'не выбрано'}`,
      `Сумма за меню: ${totalMenuPrice != null ? totalMenuPrice + ' ₽' : '—'}`,
      `Помощь по церковным традициям: ${toBit(b.need_church_help) ? 'да' : 'нет'}`,
      `Дата: ${b.event_date || 'не определена'}`,
      `Время: ${b.event_time || '—'}`,
      `Комментарий: ${b.comment || '—'}`
    ].join('\n');

    await sendMail({
      subject: `Новая заявка №${created.id} — ${clientName}`,
      text: lines
    });

    res.status(201).json({
      id: created.id,
      status: created.status,
      created_at: created.created_at,
      total_menu_price: created.total_menu_price
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Не удалось сохранить заявку' });
  }
});

app.post('/api/admin/login', (req, res) => {
  const pass = req.body?.password || req.headers['x-admin-password'];
  if (pass !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Неверный пароль' });
  }
  res.json({ ok: true });
});

app.get('/api/admin/requests', checkAdmin, async (_req, res) => {
  try {
    const pool = await poolPromise;
    const result = await pool.request().query(`
      SELECT b.*, l.title AS layout_title, m.title AS menu_title
      FROM dbo.booking_requests b
      LEFT JOIN dbo.seating_layouts l ON l.id = b.layout_id
      LEFT JOIN dbo.menus m ON m.id = b.menu_id
      ORDER BY b.created_at DESC
    `);
    res.json({ data: result.recordset });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка загрузки заявок' });
  }
});

app.patch('/api/admin/requests/:id/status', checkAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const status = toNullableString(req.body?.status);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Неверный id' });
    if (!ALLOWED_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Недопустимый статус' });
    }
    const pool = await poolPromise;
    await pool.request()
      .input('id', sql.BigInt, id)
      .input('status', sql.NVarChar(30), status)
      .query('UPDATE dbo.booking_requests SET status = @status WHERE id = @id');
    res.json({ ok: true, id, status });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Не удалось изменить статус' });
  }
});

app.get('/api/admin/layouts', checkAdmin, async (_req, res) => {
  try {
    const pool = await poolPromise;
    const result = await pool.request().query(`
      SELECT id, title, min_guests, max_guests, image_url, is_active
      FROM dbo.seating_layouts
      ORDER BY min_guests, id
    `);
    res.json({ data: result.recordset });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка загрузки схем' });
  }
});

app.post('/api/admin/layouts', checkAdmin, upload.single('image'), async (req, res) => {
  try {
    const b = req.body || {};
    const title = toNullableString(b.title);
    const minGuests = toNullableInt(b.min_guests);
    const maxGuests = toNullableInt(b.max_guests);
    if (!title) return res.status(400).json({ error: 'Укажите название' });
    if (!minGuests || !maxGuests || maxGuests < minGuests) {
      return res.status(400).json({ error: 'Проверьте лимиты гостей' });
    }
    const imageUrl = req.file ? `/uploads/${req.file.filename}` : toNullableString(b.image_url);
    const pool = await poolPromise;
    const result = await pool.request()
      .input('title', sql.NVarChar(200), title)
      .input('min_guests', sql.Int, minGuests)
      .input('max_guests', sql.Int, maxGuests)
      .input('image_url', sql.NVarChar(500), imageUrl)
      .input('is_active', sql.Bit, toBit(b.is_active ?? true))
      .query(`
        INSERT INTO dbo.seating_layouts (title, min_guests, max_guests, image_url, is_active)
        OUTPUT INSERTED.*
        VALUES (@title, @min_guests, @max_guests, @image_url, @is_active)
      `);
    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Не удалось создать схему' });
  }
});

app.put('/api/admin/layouts/:id', checkAdmin, upload.single('image'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const b = req.body || {};
    const pool = await poolPromise;
    const current = await pool.request()
      .input('id', sql.Int, id)
      .query('SELECT * FROM dbo.seating_layouts WHERE id = @id');
    const row = current.recordset[0];
    if (!row) return res.status(404).json({ error: 'Схема не найдена' });

    const title = toNullableString(b.title) ?? row.title;
    const minGuests = toNullableInt(b.min_guests) ?? row.min_guests;
    const maxGuests = toNullableInt(b.max_guests) ?? row.max_guests;
    if (maxGuests < minGuests) return res.status(400).json({ error: 'max_guests < min_guests' });

    const imageUrl = req.file ? `/uploads/${req.file.filename}` : (toNullableString(b.image_url) ?? row.image_url);
    const isActive = b.is_active === undefined ? row.is_active : toBit(b.is_active);

    const result = await pool.request()
      .input('id', sql.Int, id)
      .input('title', sql.NVarChar(200), title)
      .input('min_guests', sql.Int, minGuests)
      .input('max_guests', sql.Int, maxGuests)
      .input('image_url', sql.NVarChar(500), imageUrl)
      .input('is_active', sql.Bit, isActive)
      .query(`
        UPDATE dbo.seating_layouts
        SET title=@title, min_guests=@min_guests, max_guests=@max_guests,
            image_url=@image_url, is_active=@is_active
        OUTPUT INSERTED.*
        WHERE id=@id
      `);
    res.json(result.recordset[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Не удалось обновить схему' });
  }
});

app.delete('/api/admin/layouts/:id', checkAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const pool = await poolPromise;
    await pool.request().input('id', sql.Int, id)
      .query('DELETE FROM dbo.seating_layouts WHERE id=@id');
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Не удалось удалить схему' });
  }
});

app.get('/api/admin/menus', checkAdmin, async (_req, res) => {
  try {
    const pool = await poolPromise;
    const result = await pool.request().query(`
      SELECT id, title, category, event_types, price_per_person, description, image_url, is_active
      FROM dbo.menus
      ORDER BY id
    `);
    res.json({ data: result.recordset });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка загрузки меню' });
  }
});

app.post('/api/admin/menus', checkAdmin, upload.single('image'), async (req, res) => {
  try {
    const b = req.body || {};
    const title = toNullableString(b.title);
    const category = toNullableString(b.category);
    const price = Number(b.price_per_person);
    if (!title) return res.status(400).json({ error: 'Укажите название меню' });
    if (!ALLOWED_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: 'Недопустимая категория' });
    }
    if (!Number.isFinite(price) || price < 0) {
      return res.status(400).json({ error: 'Некорректная цена' });
    }
    const imageUrl = req.file ? `/uploads/${req.file.filename}` : toNullableString(b.image_url);
    const pool = await poolPromise;
    const result = await pool.request()
      .input('title', sql.NVarChar(200), title)
      .input('category', sql.NVarChar(50), category)
      .input('event_types', sql.NVarChar(500), toNullableString(b.event_types))
      .input('price_per_person', sql.Decimal(10, 2), price)
      .input('description', sql.NVarChar(sql.MAX), toNullableString(b.description))
      .input('image_url', sql.NVarChar(500), imageUrl)
      .input('is_active', sql.Bit, toBit(b.is_active ?? true))
      .query(`
        INSERT INTO dbo.menus
          (title, category, event_types, price_per_person, description, image_url, is_active)
        OUTPUT INSERTED.*
        VALUES (@title, @category, @event_types, @price_per_person, @description, @image_url, @is_active)
      `);
    res.status(201).json(result.recordset[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Не удалось создать меню' });
  }
});

app.put('/api/admin/menus/:id', checkAdmin, upload.single('image'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const b = req.body || {};
    const pool = await poolPromise;
    const current = await pool.request()
      .input('id', sql.Int, id)
      .query('SELECT * FROM dbo.menus WHERE id=@id');
    const row = current.recordset[0];
    if (!row) return res.status(404).json({ error: 'Меню не найдено' });

    const title = toNullableString(b.title) ?? row.title;
    const category = toNullableString(b.category) ?? row.category;
    const price = b.price_per_person === undefined ? row.price_per_person : Number(b.price_per_person);
    if (!ALLOWED_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: 'Недопустимая категория' });
    }
    if (!Number.isFinite(price) || price < 0) {
      return res.status(400).json({ error: 'Некорректная цена' });
    }
    const imageUrl = req.file ? `/uploads/${req.file.filename}` : (toNullableString(b.image_url) ?? row.image_url);
    const isActive = b.is_active === undefined ? row.is_active : toBit(b.is_active);

    const result = await pool.request()
      .input('id', sql.Int, id)
      .input('title', sql.NVarChar(200), title)
      .input('category', sql.NVarChar(50), category)
      .input('event_types', sql.NVarChar(500), toNullableString(b.event_types) ?? row.event_types)
      .input('price_per_person', sql.Decimal(10, 2), price)
      .input('description', sql.NVarChar(sql.MAX), toNullableString(b.description) ?? row.description)
      .input('image_url', sql.NVarChar(500), imageUrl)
      .input('is_active', sql.Bit, isActive)
      .query(`
        UPDATE dbo.menus
        SET title=@title, category=@category, event_types=@event_types,
            price_per_person=@price_per_person, description=@description,
            image_url=@image_url, is_active=@is_active
        OUTPUT INSERTED.*
        WHERE id=@id
      `);
    res.json(result.recordset[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Не удалось обновить меню' });
  }
});

app.delete('/api/admin/menus/:id', checkAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const pool = await poolPromise;
    await pool.request().input('id', sql.Int, id)
      .query('DELETE FROM dbo.menus WHERE id=@id');
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Не удалось удалить меню' });
  }
});

app.get('/admin', (_req, res) => {
  res.sendFile(path.join(__dirname, 'admin.html'));
});

app.listen(PORT, () => {
  console.log(`Server started: http://localhost:${PORT}`);
  console.log(`Admin panel:   http://localhost:${PORT}/admin`);
  console.log(`Uploads:       http://localhost:${PORT}/uploads`);
});