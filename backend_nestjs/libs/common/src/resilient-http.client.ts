import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import axios, { AxiosError, AxiosInstance, Method } from 'axios';

export interface HttpRequestOptions {
  headers?: Record<string, string>;
  authorization?: string;
  correlationId?: string;
  params?: Record<string, unknown>;
  data?: unknown;
  timeoutMs?: number;
}

interface CircuitState {
  state: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
  failures: number;
  openedAt: number;
}

const DEFAULT_TIMEOUT_MS = 3000;
const MAX_GET_RETRIES = 3;
const CIRCUIT_FAILURE_THRESHOLD = 5;
const CIRCUIT_OPEN_MS = 30_000;

/**
 * Shared HTTP client with 3s timeout, GET retries (up to 3), circuit breaker,
 * and automatic forwarding of Authorization and X-Correlation-Id headers.
 */
@Injectable()
export class ResilientHttpClient {
  private readonly logger = new Logger(ResilientHttpClient.name);
  private readonly http: AxiosInstance = axios.create({ timeout: DEFAULT_TIMEOUT_MS });
  private readonly circuits = new Map<string, CircuitState>();

  async get<T = unknown>(url: string, options?: HttpRequestOptions): Promise<T> {
    return this.request<T>('GET', url, options);
  }

  async post<T = unknown>(
    url: string,
    data?: unknown,
    options?: HttpRequestOptions,
  ): Promise<T> {
    return this.request<T>('POST', url, { ...options, data });
  }

  async patch<T = unknown>(
    url: string,
    data?: unknown,
    options?: HttpRequestOptions,
  ): Promise<T> {
    return this.request<T>('PATCH', url, { ...options, data });
  }

  async put<T = unknown>(
    url: string,
    data?: unknown,
    options?: HttpRequestOptions,
  ): Promise<T> {
    return this.request<T>('PUT', url, { ...options, data });
  }

  async delete<T = unknown>(url: string, options?: HttpRequestOptions): Promise<T> {
    return this.request<T>('DELETE', url, options);
  }

  async request<T = unknown>(
    method: Method,
    url: string,
    options: HttpRequestOptions = {},
  ): Promise<T> {
    const key = this.getOriginKey(url);
    const circuit = this.getCircuit(key);

    if (circuit.state === 'OPEN') {
      if (Date.now() - circuit.openedAt < CIRCUIT_OPEN_MS) {
        throw new ServiceUnavailableException({
          code: 'DICH_VU_KHONG_PHAN_HOI',
          message: `Dịch vụ ${key} tạm ngưng (circuit open)`,
        });
      }
      circuit.state = 'HALF_OPEN';
    }

    const upperMethod = String(method).toUpperCase();
    const maxAttempts = upperMethod === 'GET' ? MAX_GET_RETRIES : 1;

    const headers: Record<string, string> = { ...(options.headers ?? {}) };
    if (options.authorization && !headers.Authorization && !headers.authorization) {
      headers.Authorization = options.authorization;
    }
    if (options.correlationId && !headers['X-Correlation-Id'] && !headers['x-correlation-id']) {
      headers['X-Correlation-Id'] = options.correlationId;
    }

    let lastError: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await this.http.request<T>({
          method: upperMethod as Method,
          url,
          headers,
          params: options.params,
          data: options.data,
          timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        });
        this.recordSuccess(circuit);
        return response.data;
      } catch (err) {
        lastError = err;
        const status = (err as AxiosError)?.response?.status;
        // 4xx client/business errors should not retry or trip the circuit breaker.
        if (status && status >= 400 && status < 500) {
          this.recordSuccess(circuit);
          throw err;
        }
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 100 * attempt));
        }
      }
    }

    this.recordFailure(key, circuit);
    this.logger.warn(
      `HTTP ${upperMethod} ${url} failed after ${maxAttempts} attempt(s): ${
        lastError instanceof Error ? lastError.message : String(lastError)
      }`,
    );
    throw new ServiceUnavailableException({
      code: 'DICH_VU_KHONG_PHAN_HOI',
      message: `Dịch vụ phụ thuộc không phản hồi (${key})`,
    });
  }

  private getOriginKey(url: string): string {
    try {
      return new URL(url).origin;
    } catch {
      return url;
    }
  }

  private getCircuit(key: string): CircuitState {
    let state = this.circuits.get(key);
    if (!state) {
      state = { state: 'CLOSED', failures: 0, openedAt: 0 };
      this.circuits.set(key, state);
    }
    return state;
  }

  private recordSuccess(circuit: CircuitState): void {
    circuit.state = 'CLOSED';
    circuit.failures = 0;
    circuit.openedAt = 0;
  }

  private recordFailure(key: string, circuit: CircuitState): void {
    circuit.failures += 1;
    if (circuit.state === 'HALF_OPEN' || circuit.failures >= CIRCUIT_FAILURE_THRESHOLD) {
      circuit.state = 'OPEN';
      circuit.openedAt = Date.now();
      this.logger.error(`Circuit OPEN for ${key} (${circuit.failures} failures)`);
    }
  }
}
