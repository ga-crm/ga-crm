import { Global, Module } from '@nestjs/common';
import { GeoService } from './units/geo.service.js';
import { GeoController } from './units/geo.controller.js';

/** Decided 26/11/2026: provinces and communes after 1 July 2025, shared by every module. */
@Global()
@Module({
  controllers: [GeoController],
  providers: [GeoService],
  exports: [GeoService],
})
export class GeoModule {}
