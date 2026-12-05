import { BadRequestException } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import * as path from 'node:path';
import 'multer';

export interface ParsedImportRow {
  rowNumber: number;
  values: string[];
  byKey: Record<string, string>;
}

export interface ImportResult {
  success: number;
  failed: number;
  errors: Array<{ row: number; error: string }>;
  message: string;
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function normalizeHeader(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, '');
}

function cellToString(val: ExcelJS.CellValue): string {
  if (val == null) return '';
  if (typeof val === 'object') {
    if ('text' in val && typeof val.text === 'string') return val.text.trim();
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText
        .map((r) => r.text)
        .join('')
        .trim();
    }
    if ('result' in val && val.result != null) return String(val.result).trim();
  }
  return String(val).trim();
}

/** Đọc file .csv hoặc .xlsx thành danh sách dòng chuẩn hóa để import */
export async function docBangImport(
  file: Express.Multer.File,
): Promise<ParsedImportRow[]> {
  if (!file) {
    throw new BadRequestException('Vui lòng tải lên tệp .csv hoặc .xlsx');
  }

  const ext = path.extname(file.originalname || '').toLowerCase();
  const maxRows = Number(process.env.IMPORT_MAX_ROWS ?? 1000);
  const rawRows: Array<{ rowNumber: number; values: string[] }> = [];

  if (ext === '.csv' || file.mimetype.includes('csv')) {
    const text = file.buffer.toString('utf8').replace(/^\uFEFF/, '');
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      throw new BadRequestException('File CSV không có dữ liệu để import');
    }
    const headerLine = lines[0];
    const delimiter =
      headerLine.includes(';') && !headerLine.includes(',') ? ';' : ',';
    for (let i = 0; i < lines.length; i += 1) {
      rawRows.push({
        rowNumber: i + 1,
        values: parseCsvLine(lines[i], delimiter),
      });
    }
  } else if (ext === '.xlsx' || ext === '.xls') {
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(file.buffer as any);
    } catch {
      throw new BadRequestException(
        'File Excel không hợp lệ hoặc bị hỏng (chỉ hỗ trợ .xlsx/.csv)',
      );
    }
    const sheet = workbook.worksheets[0];
    if (!sheet) {
      throw new BadRequestException('File Excel không có worksheet nào');
    }
    sheet.eachRow((row, rowNumber) => {
      const values: string[] = [];
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        values[colNumber - 1] = cellToString(cell.value);
      });
      if (values.some((v) => v && v.length > 0)) {
        rawRows.push({ rowNumber, values });
      }
    });
  } else {
    throw new BadRequestException('Chỉ hỗ trợ tệp định dạng .csv hoặc .xlsx');
  }

  if (rawRows.length < 2) {
    throw new BadRequestException('Tệp không có dòng dữ liệu nào');
  }
  if (rawRows.length - 1 > maxRows) {
    throw new BadRequestException(
      `Số dòng vượt quá giới hạn tối đa ${maxRows} dòng`,
    );
  }

  const headers = rawRows[0].values.map((h) => normalizeHeader(h || ''));
  return rawRows.slice(1).map((r) => {
    const byKey: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) byKey[h] = (r.values[idx] ?? '').trim();
    });
    return { rowNumber: r.rowNumber, values: r.values, byKey };
  });
}

export function layGiaTriCot(
  row: ParsedImportRow,
  keys: string[],
  fallbackIndex: number,
): string {
  for (const key of keys) {
    const hit = row.byKey[key.toLowerCase()];
    if (hit !== undefined) return hit.trim();
  }
  return (row.values[fallbackIndex] ?? '').trim();
}

export async function chayImportDong(
  rows: ParsedImportRow[],
  handler: (row: ParsedImportRow) => Promise<void>,
): Promise<ImportResult> {
  const result: ImportResult = {
    success: 0,
    failed: 0,
    errors: [],
    message: '',
  };

  for (const row of rows) {
    try {
      await handler(row);
      result.success += 1;
    } catch (e: any) {
      result.failed += 1;
      const msg =
        e?.response?.message ?? e?.message ?? 'Lỗi không xác định khi lưu dòng';
      result.errors.push({
        row: row.rowNumber,
        error: Array.isArray(msg) ? msg.join(', ') : String(msg),
      });
    }
  }

  result.message = `Import hoàn tất: ${result.success} thành công, ${result.failed} thất bại`;
  return result;
}
