import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { Readable } from 'node:stream';
import {
  ApiException,
  ErrorCode,
  forbidden,
  notFound,
} from '../../../common/errors.js';
import { isId } from '../../../common/pagination.js';
import type { Actor } from '../../../common/rbac.js';
import { newId } from '../../../core/persistence/ids.js';
import { ObjectStorage } from '../../../core/storage/object-storage.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { squarePhoto } from './user-avatar-image.util.js';
import { avatarOf, replaceAvatar } from './user-avatar.queries.js';
import { isAvatarImage } from './user-avatar.rules.js';

/**
 * Decided 18/12/2026 (owner): each person of a GA sets their own photo; everyone of the GA sees it,
 * nobody outside it (TEN-3). A photo is no customer data, so it carries no masking. Changes are
 * audited without the image.
 */
@Injectable()
export class UserAvatarService {
  private readonly logger = new Logger(UserAvatarService.name);

  constructor(
    private readonly tenantDb: TenantDb,
    private readonly storage: ObjectStorage,
    private readonly audit: AuditService,
  ) {}

  /** Checks and re-encodes the photo, stores it, then points the account at it. */
  async upload(actor: Actor, bytes: Buffer): Promise<void> {
    const tenantId = this.tenantOf(actor);
    if (!this.storage.enabled)
      throw new ApiException(
        HttpStatus.SERVICE_UNAVAILABLE,
        ErrorCode.StorageUnavailable,
      );
    if (!isAvatarImage(bytes))
      throw new ApiException(
        HttpStatus.UNSUPPORTED_MEDIA_TYPE,
        ErrorCode.ImageType,
      );
    const photo = await squarePhoto(bytes);
    const key = `t/${tenantId}/avatars/${actor.id}/${newId()}`;
    await this.storage.put(key, photo, 'image/webp');
    try {
      await this.save(actor, tenantId, key);
    } catch (error) {
      await this.storage.remove([key]).catch(() => undefined);
      throw error;
    }
  }

  async remove(actor: Actor): Promise<void> {
    await this.save(actor, this.tenantOf(actor), null);
  }

  /** The photo of someone of the actor's GA; anyone else, or no photo, looks missing. */
  async open(actor: Actor, userId: string): Promise<Readable> {
    const tenantId = this.tenantOf(actor);
    if (!isId(userId)) throw notFound();
    const photo = await this.tenantDb.run({ tenantId }, (db) =>
      avatarOf(db, tenantId, userId),
    );
    if (!photo) throw notFound();
    return this.storage.get(photo.key);
  }

  private tenantOf(actor: Actor): string {
    if (!actor.tenantId) throw forbidden();
    return actor.tenantId;
  }

  private async save(actor: Actor, tenantId: string, key: string | null) {
    const previous = await this.tenantDb.run({ tenantId }, async (db) => {
      const previous = await replaceAvatar(db, tenantId, actor.id, key);
      await this.audit.record(
        {
          tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'user',
          entityId: actor.id,
          meta: { fields: ['avatar'], removed: key === null },
        },
        db,
      );
      return previous;
    });
    // The old photo goes once the account no longer points at it
    if (previous)
      await this.storage.remove([previous]).catch((error: unknown) => {
        this.logger.warn(`Old avatar not removed: ${String(error)}`);
      });
  }
}
