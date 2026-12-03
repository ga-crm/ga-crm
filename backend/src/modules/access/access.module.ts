import { Module } from '@nestjs/common';
import { AccessService } from './reach/access.service.js';

/** Who may see and do what: rules every module asks, depending on no other module. */
@Module({
  providers: [AccessService],
  exports: [AccessService],
})
export class AccessModule {}
