import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { JwtAuthGuard } from './jwt-auth.guard';
import { ResilientHttpClient } from './resilient-http.client';
import { RolesGuard } from './roles.guard';

@Module({
  imports: [JwtModule.register({})],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    ResilientHttpClient,
  ],
  exports: [ResilientHttpClient],
})
export class CommonModule {}
