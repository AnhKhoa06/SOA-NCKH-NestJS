/**
 * Xuất toàn bộ dữ liệu demo từ 7 cơ sở dữ liệu MySQL cục bộ thành 1 tệp `demo-backup.sql`
 * tương thích 100% với MySQL 8 trên Linux (giữ đúng tên bảng PascalCase phân biệt hoa/thường).
 *
 * Chạy ở thư mục gốc dự án:
 *   node scripts/export-demo-db.js
 */
const fs = require('fs');
const path = require('path');

const dotenv = require(path.resolve('backend_nestjs/node_modules/dotenv'));
const mysql = require(path.resolve('backend_nestjs/node_modules/mysql2/promise'));

dotenv.config({ path: path.resolve('backend_nestjs/.env') });

const DB_SPECS = [
  { db: 'qldatn_auth', sql: 'backend_nestjs/apps/auth-service/database.sql' },
  { db: 'qldatn_sinhvien', sql: 'backend_nestjs/apps/sinh-vien-service/database.sql' },
  { db: 'qldatn_detai', sql: 'backend_nestjs/apps/de-tai-service/database.sql' },
  { db: 'qldatn_dangky', sql: 'backend_nestjs/apps/dang-ky-service/database.sql' },
  { db: 'qldatn_thongbao', sql: 'backend_nestjs/apps/notification-service/database.sql' },
  { db: 'qldatn_baocao', sql: 'backend_nestjs/apps/report-service/database.sql' },
  { db: 'qldatn_ai', sql: 'backend_nestjs/apps/ai-service/database.sql' },
];

// Không cần mang các bảng kỹ thuật/token cũ sang môi trường Cloud mới
const SKIP_TABLES = new Set([
  'refreshtoken',
  'outboxevent',
  'processedevent',
  'sukiendaxuly',
]);

/** Đọc tên bảng và tên cột đúng hoa/thường từ database.sql để khớp tuyệt đối với MySQL Linux */
function parseSchemaCaseMap(sqlRelPath) {
  const tableMap = new Map();
  const fullPath = path.resolve(sqlRelPath);
  if (!fs.existsSync(fullPath)) return tableMap;
  const content = fs.readFileSync(fullPath, 'utf8');
  const re = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?([A-Za-z0-9_]+)`?/gi;
  let m;
  while ((m = re.exec(content)) !== null) {
    tableMap.set(m[1].toLowerCase(), m[1]);
  }
  return tableMap;
}

function escapeSqlValue(val) {
  if (val === null || val === undefined) return 'NULL';
  if (val instanceof Date) {
    const pad = (n) => String(n).padStart(2, '0');
    const s = `${val.getFullYear()}-${pad(val.getMonth() + 1)}-${pad(val.getDate())} ${pad(val.getHours())}:${pad(val.getMinutes())}:${pad(val.getSeconds())}`;
    return `'${s}'`;
  }
  if (typeof val === 'boolean') return val ? '1' : '0';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
  if (Buffer.isBuffer(val)) return `X'${val.toString('hex')}'`;
  const raw = typeof val === 'object' ? JSON.stringify(val) : String(val);
  const str = raw
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
  return `'${str}'`;
}

async function main() {
  const outPath = path.resolve(process.argv[2] || 'demo-backup.sql');
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS ?? process.env.DB_PASSWORD ?? '',
  });

  const chunks = [];
  chunks.push('-- SOA-NCKH Demo Data Export (Linux MySQL 8 case-sensitive safe)');
  chunks.push(`-- Generated at: ${new Date().toISOString()}`);
  chunks.push('SET NAMES utf8mb4;');
  chunks.push('SET FOREIGN_KEY_CHECKS = 0;');
  chunks.push('');

  let totalRows = 0;

  for (const { db, sql } of DB_SPECS) {
    const [exists] = await conn.query(
      `SELECT SCHEMA_NAME FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME = ?`,
      [db],
    );
    if (!exists.length) {
      console.log(`  [Bỏ qua] Không tìm thấy CSDL ${db}`);
      continue;
    }

    const caseMap = parseSchemaCaseMap(sql);
    chunks.push(`USE \`${db}\`;`);
    const [tables] = await conn.query(
      `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME`,
      [db],
    );

    for (const { TABLE_NAME: rawTable } of tables) {
      const lower = rawTable.toLowerCase();
      if (SKIP_TABLES.has(lower)) continue;
      // Chỉ xuất các bảng có trong database.sql để tránh lệch bảng trên Cloud
      const targetTable = caseMap.get(lower);
      if (!targetTable) continue;

      const [cols] = await conn.query(
        `SELECT COLUMN_NAME, EXTRA FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION`,
        [db, rawTable],
      );
      const insertCols = cols
        .filter((c) => !String(c.EXTRA || '').toUpperCase().includes('GENERATED'))
        .map((c) => c.COLUMN_NAME);

      if (!insertCols.length) continue;

      const colSelect = insertCols.map((c) => `\`${c}\``).join(', ');
      const [rows] = await conn.query(`SELECT ${colSelect} FROM \`${db}\`.\`${rawTable}\``);

      chunks.push(`DELETE FROM \`${targetTable}\`;`);
      if (rows.length > 0) {
        for (const row of rows) {
          const values = insertCols.map((c) => escapeSqlValue(row[c])).join(', ');
          chunks.push(`INSERT INTO \`${targetTable}\` (${colSelect}) VALUES (${values});`);
        }
        totalRows += rows.length;
      }
      console.log(`  ${db}.${targetTable}: ${rows.length} dòng`);
    }
    chunks.push('');
  }

  chunks.push('SET FOREIGN_KEY_CHECKS = 1;');
  chunks.push('');

  fs.writeFileSync(outPath, chunks.join('\n'), 'utf8');
  await conn.end();
  console.log(`\nĐã xuất thành công ${totalRows} dòng dữ liệu -> ${outPath}`);
}

main().catch((err) => {
  console.error('Lỗi xuất dữ liệu:', err.message || err);
  process.exit(1);
});
