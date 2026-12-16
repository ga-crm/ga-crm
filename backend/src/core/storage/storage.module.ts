import { Global, Module } from '@nestjs/common';
import { DiskSpace } from './disk-space.js';
import { ObjectStorage } from './object-storage.js';

@Global()
@Module({ providers: [ObjectStorage, DiskSpace], exports: [ObjectStorage, DiskSpace] })
export class StorageModule {}
