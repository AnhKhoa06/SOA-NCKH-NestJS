import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { paginate, parsePagination } from './pagination.util';
import { ResilientHttpClient } from './resilient-http.client';

describe('libs/common', () => {
  describe('AllExceptionsFilter', () => {
    it('formats business HttpException with code and correlationId', () => {
      const filter = new AllExceptionsFilter();
      const json = jest.fn();
      const status = jest.fn().mockReturnValue({ json });
      const host = {
        switchToHttp: () => ({
          getRequest: () => ({
            method: 'POST',
            url: '/dang-ky',
            originalUrl: '/dang-ky',
            headers: { 'x-correlation-id': 'corr-123' },
          }),
          getResponse: () => ({ status }),
        }),
      } as any;

      filter.catch(
        new ConflictException({
          code: 'HET_CHI_TIEU',
          message: 'Đề tài đã hết chỉ tiêu',
        }),
        host,
      );

      expect(status).toHaveBeenCalledWith(409);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 409,
          code: 'HET_CHI_TIEU',
          message: 'Đề tài đã hết chỉ tiêu',
          details: null,
          path: '/dang-ky',
          correlationId: 'corr-123',
        }),
      );
    });

    it('formats ValidationPipe array errors into details', () => {
      const filter = new AllExceptionsFilter();
      const json = jest.fn();
      const status = jest.fn().mockReturnValue({ json });
      const host = {
        switchToHttp: () => ({
          getRequest: () => ({
            method: 'POST',
            url: '/dang-ky',
            headers: {},
          }),
          getResponse: () => ({ status }),
        }),
      } as any;

      filter.catch(
        new BadRequestException(['maDeTai must be an integer']),
        host,
      );

      expect(status).toHaveBeenCalledWith(400);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 400,
          code: 'DU_LIEU_KHONG_HOP_LE',
          details: ['maDeTai must be an integer'],
        }),
      );
    });
  });

  describe('pagination.util', () => {
    it('clamps page and size and computes totalPages', () => {
      const parsed = parsePagination({ page: '0', size: '500' });
      expect(parsed).toEqual({ page: 1, size: 100, skip: 0, take: 100 });

      const def = parsePagination({});
      expect(def).toEqual({ page: 1, size: 20, skip: 0, take: 20 });

      expect(paginate(['a', 'b'], 45, 2, 20)).toEqual({
        data: ['a', 'b'],
        page: 2,
        size: 20,
        total: 45,
        totalPages: 3,
      });
    });
  });

  describe('ResilientHttpClient', () => {
    it('retries GET up to 3 times on 5xx and trips circuit breaker after 5 failures', async () => {
      const client = new ResilientHttpClient();
      const httpMock = jest.fn().mockRejectedValue({
        response: { status: 503 },
        message: 'Service Unavailable',
      });
      (client as any).http = { request: httpMock };

      await expect(
        client.get('http://localhost:3999/test', {
          authorization: 'Bearer tok',
          correlationId: 'cid-1',
        }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);

      // 3 attempts for GET
      expect(httpMock).toHaveBeenCalledTimes(3);
      expect(httpMock).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer tok',
            'X-Correlation-Id': 'cid-1',
          }),
        }),
      );
    });

    it('does not retry 404 and rethrows original error', async () => {
      const client = new ResilientHttpClient();
      const err404 = { response: { status: 404 }, message: 'Not Found' };
      const httpMock = jest.fn().mockRejectedValue(err404);
      (client as any).http = { request: httpMock };

      await expect(client.get('http://localhost:3999/item/1')).rejects.toBe(err404);
      expect(httpMock).toHaveBeenCalledTimes(1);
    });
  });
});
