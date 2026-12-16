import { HttpStatus, Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { Readable } from 'node:stream';
import { ApiException, ErrorCode, forbidden, notFound, validationException } from '../../../common/errors.js';
import { isId } from '../../../common/pagination.js';
import { Role } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { newId } from '../../../core/persistence/ids.js';
import { DiskSpace } from '../../../core/storage/disk-space.js';
import { ObjectStorage } from '../../../core/storage/object-storage.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { processImage, sniffImage } from '../../leads/leads.api.js';
import { NotificationsService } from '../../notifications/notifications.api.js';
import { activeUserIdsWithRoles } from '../../users/users.api.js';
import { type ListFeedbackQueryDto, SendFeedbackDto } from './feedback.dto.js';
import { feedbackImages, feedbackPage, insertFeedback, sentSince } from './feedback.queries.js';
import type { FeedbackUpload } from './feedback-upload.util.js';
import {
  FEEDBACK_RULES,
  type FeedbackImage,
  imageView,
  retryAfterSeconds,
  sendRefusal,
} from './feedback.rules.js';

/**
 * Decided 17/12/2026 (owner): feedback on the platform. Every role of a GA sends it, named; only
 * the GA director reads it.
 */
@Injectable()
export class FeedbackService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly storage: ObjectStorage,
    private readonly disk: DiskSpace,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  /** Anyone signed in to a GA; platform staff have no director to write to. */
  private senderScope(actor: Actor): Scope {
    if (!actor.tenantId) throw forbidden();
    return { tenantId: actor.tenantId };
  }

  /** The GA director only: the route says so too, the service checks again. */
  private readerScope(actor: Actor): Scope {
    if (!actor.tenantId || !actor.roles.includes(Role.GAD)) throw forbidden();
    return { tenantId: actor.tenantId };
  }

  async send(actor: Actor, upload: FeedbackUpload): Promise<{ id: string }> {
    const scope = this.senderScope(actor);
    const dto = plainToInstance(SendFeedbackDto, upload.fields);
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    if (errors.length > 0) throw validationException(errors);
    await this.checkImages(upload.files);
    const now = Date.now();
    // The day's limit first: no image work for a refused feedback
    const state = await this.tenantDb.run(scope, (db) =>
      sentSince(db, scope.tenantId, actor.id, new Date(now - FEEDBACK_RULES.daily.ms)),
    );
    const refusal = sendRefusal(state);
    if (refusal)
      throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, refusal, undefined, retryAfterSeconds(state, now));
    const id = newId();
    const images = await this.storeImages(scope.tenantId, id, upload.files);
    try {
      await this.tenantDb.run(scope, async (db) => {
        await insertFeedback(db, {
          id,
          tenantId: scope.tenantId,
          authorId: actor.id,
          kind: dto.kind,
          body: dto.body,
          page: dto.page ?? null,
          images,
        });
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action: AuditAction.Create,
            entity: 'feedback',
            entityId: id,
            meta: { kind: dto.kind, images: images.length },
          },
          db,
        );
        const directors = await activeUserIdsWithRoles(db, scope.tenantId, actor.id, [Role.GAD]);
        await this.notifications.notifyLater(
          scope,
          directors.map((person) => person.id),
          { type: 'FEEDBACK_NEW', data: { kind: dto.kind, authorId: actor.id }, link: '/feedback' },
          db,
        );
      });
    } catch (error) {
      await this.storage.remove(images.flatMap((image) => [image.key, image.thumbKey])).catch(() => undefined);
      throw error;
    }
    return { id };
  }

  /** Every screenshot is a JPEG, PNG or WebP by its bytes, and there is room to keep it. */
  private async checkImages(files: Buffer[]): Promise<void> {
    if (files.length === 0) return;
    if (files.length > FEEDBACK_RULES.images) throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
    if (!this.storage.enabled) throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, ErrorCode.StorageUnavailable);
    if (files.some((bytes) => !sniffImage(bytes)))
      throw new ApiException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, ErrorCode.ImageType);
    if ((await this.disk.status()).low)
      throw new ApiException(HttpStatus.INSUFFICIENT_STORAGE, ErrorCode.StorageDiskFull);
  }

  /** Re-encodes each screenshot (no metadata kept) and stores it with a small copy, one at a time. */
  private async storeImages(tenantId: string, feedbackId: string, files: Buffer[]): Promise<FeedbackImage[]> {
    const stored: FeedbackImage[] = [];
    try {
      for (const bytes of files) {
        const image = await processImage(bytes);
        const id = newId();
        const key = `t/${tenantId}/feedback/${feedbackId}/${id}`;
        const entry = { id, key, thumbKey: `${key}-thumb`, width: image.width, height: image.height, size: image.full.length + image.thumb.length };
        await this.storage.put(entry.key, image.full, 'image/webp');
        await this.storage.put(entry.thumbKey, image.thumb, 'image/webp');
        stored.push(entry);
      }
    } catch (error) {
      await this.storage.remove(stored.flatMap((image) => [image.key, image.thumbKey])).catch(() => undefined);
      throw error;
    }
    return stored;
  }

  async list(actor: Actor, query: ListFeedbackQueryDto) {
    const scope = this.readerScope(actor);
    const { page, pageSize } = query;
    const { rows, total } = await this.tenantDb.run(scope, (db) =>
      feedbackPage(db, scope.tenantId, { kind: query.kind, limit: pageSize, offset: (page - 1) * pageSize }),
    );
    return {
      items: rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        body: row.body,
        page: row.page,
        createdAt: row.createdAt,
        author: { id: row.authorId, name: row.authorName, agentCode: row.authorCode },
        images: imageView(row.images),
      })),
      page,
      pageSize,
      total,
    };
  }

  /** A screenshot for the GA director; anything else looks missing (TEN-3). */
  async image(actor: Actor, feedbackId: string, imageId: string, small: boolean): Promise<{ body: Readable }> {
    const scope = this.readerScope(actor);
    if (!isId(feedbackId) || !isId(imageId)) throw notFound();
    const images = await this.tenantDb.run(scope, (db) => feedbackImages(db, scope.tenantId, feedbackId));
    const image = images?.find((item) => item.id === imageId);
    if (!image) throw notFound();
    return { body: await this.storage.get(small ? image.thumbKey : image.key) };
  }
}
