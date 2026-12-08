export interface PaginationQuery {
  page?: number | string;
  size?: number | string;
}

export interface ParsedPagination {
  page: number;
  size: number;
  skip: number;
  take: number;
}

export interface PaginatedResult<T> {
  data: T[];
  page: number;
  size: number;
  total: number;
  totalPages: number;
}

/**
 * Parse and clamp pagination parameters (page >= 1, 1 <= size <= 100, default 20).
 */
export function parsePagination(query?: PaginationQuery): ParsedPagination {
  const rawPage = Number(query?.page);
  const rawSize = Number(query?.size);

  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const size =
    Number.isFinite(rawSize) && rawSize >= 1
      ? Math.min(100, Math.floor(rawSize))
      : 20;

  return {
    page,
    size,
    skip: (page - 1) * size,
    take: size,
  };
}

/**
 * Build a standardized paginated response object.
 */
export function paginate<T>(
  data: T[],
  total: number,
  page: number,
  size: number,
): PaginatedResult<T> {
  return {
    data,
    page,
    size,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / size),
  };
}
