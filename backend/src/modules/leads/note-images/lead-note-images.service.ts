import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { Readable } from 'node:stream';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import { isId } from '../../../common/pagination.js';
import { newId } from '../../../core/persistence/ids.js';
import type { Actor } from '../../../common/rbac.js';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../config/env.validation.js';
import { DiskSpace } from '../../../core/storage/disk-space.js';
import { ObjectStorage } from '../../../core/storage/object-storage.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { PlanLimitsService } from '../../tenants/tenants.api.js';
import { LeadAccess } from '../shared/lead.access.js';
import { configureImageWork, processImage } from './image-processing.util.js';
import {
  attachImages,
  findImage,
  insertImage,
  type NoteImage,
  removeWaitingImages,
  uploadState,
  waitingTwin,
  wroteFirstNote,
} from './lead-note-images.queries.js';
import { NOTE_EDIT_MS, NOTE_IMAGE_RULES, retryAfterSeconds, sniffImage, uploadRefusal } from './lead-note-images.rules.js';

const STATUS_OF: Partial<Record<ErrorCode, HttpStatus>> = {
  [ErrorCode.UploadRateLimited]: HttpStatus.TOO_MANY_REQUESTS,
  [ErrorCode.LeadImageLimit]: HttpStatus.CONFLICT,
  [ErrorCode.PlanStorageLimit]: HttpStatus.CONFLICT,
};

/**
 * Decided 17/12/2026 (owner): images on a lead's notes. Whoever writes the notes uploads an image,
 * which waits until a note carries it; whoever reads the notes sees it, streamed by the API. Decided
 * 26/12/2026 (owner): the lead's description takes images the same way, from whoever may change it.
 */
@Injectable()
export class LeadNoteImagesService {
  private readonly logger = new Logger(LeadNoteImagesService.name);

  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leadAccess: LeadAccess,
    private readonly storage: ObjectStorage,
    private readonly planLimits: PlanLimitsService,
    private readonly disk: DiskSpace,
    config: ConfigService<Env, true>,
  ) {
    configureImageWork({
      uploads: config.get('NOTE_IMAGE_UPLOADS_AT_ONCE', { infer: true }),
      work: config.get('NOTE_IMAGE_WORK_AT_ONCE', { infer: true }),
    });
  }

  /**
   * The assignee writes the notes. Decided 30/12/2026 (owner): whoever added the lead with a first
   * note (a manager, for an agent) sends that note's images too, while they may still edit it (NOTE-8).
   */
  private async requireNoteWriter(actor: Actor, leadId: string, now: number, db: EntityManager) {
    const lead = await this.leadAccess.requireVisible(actor, leadId, db);
    const owned = { tenantId: lead.tenantId, leadId: lead.id, uploaderId: actor.id };
    if (!this.leadAccess.isAssignee(actor, lead) && !(await wroteFirstNote(db, owned, new Date(now - NOTE_EDIT_MS))))
      throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.LeadNotYours);
    return lead;
  }

  /** Checks the limits, re-encodes the image, stores both sizes, then records it as waiting. */
  async upload(actor: Actor, leadId: string, bytes: Buffer, forDescription = false): Promise<NoteImage> {
    if (!this.storage.enabled)
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, ErrorCode.StorageUnavailable);
    if (!sniffImage(bytes)) throw new ApiException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, ErrorCode.ImageType);
    // The disk of a local object storage, shared with PostgreSQL, keeps its room
    if ((await this.disk.status()).low)
      throw new ApiException(HttpStatus.INSUFFICIENT_STORAGE, ErrorCode.StorageDiskFull);
    const scope = this.leadAccess.scopeOf(actor);
    const now = Date.now();
    // Who may upload and the limits first: no image work or network call for a refused upload
    const owned = await this.tenantDb.run(scope, async (db) => {
      const lead = forDescription
        ? await this.leadAccess.requireWorkable(actor, leadId, db)
        : await this.requireNoteWriter(actor, leadId, now, db);
      const owned = { tenantId: lead.tenantId, leadId: lead.id, uploaderId: actor.id };
      const state = await uploadState(db, owned, {
        burst: new Date(now - NOTE_IMAGE_RULES.burst.ms),
        day: new Date(now - NOTE_IMAGE_RULES.daily.ms),
      });
      const { storageMb } = await this.planLimits.limits(scope, db);
      const refusal = uploadRefusal({ ...state, storageMb, adding: bytes.length });
      if (refusal)
        throw new ApiException(
          STATUS_OF[refusal] ?? HttpStatus.CONFLICT,
          refusal,
          undefined,
          refusal === ErrorCode.UploadRateLimited ? retryAfterSeconds(state, now) : undefined,
        );
      return owned;
    });
    const image = await processImage(bytes);
    // The same photo picked again for this lead: the waiting upload is used
    const twin = await this.tenantDb.run(scope, (db) => waitingTwin(db, owned, image.sha256));
    if (twin) return { id: twin.id, width: twin.width, height: twin.height };
    const id = newId();
    const stored = {
      id,
      ...owned,
      storageKey: `t/${owned.tenantId}/lead-notes/${owned.leadId}/${id}`,
      thumbKey: `t/${owned.tenantId}/lead-notes/${owned.leadId}/${id}-thumb`,
      size: image.full.length + image.thumb.length,
      width: image.width,
      height: image.height,
      sha256: image.sha256,
    };
    await this.storage.put(stored.storageKey, image.full, 'image/webp');
    await this.storage.put(stored.thumbKey, image.thumb, 'image/webp');
    try {
      await this.tenantDb.run(scope, (db) => insertImage(db, stored));
    } catch (error) {
      await this.storage.remove([stored.storageKey, stored.thumbKey]).catch(() => undefined);
      throw error;
    }
    return { id, width: image.width, height: image.height };
  }

  /**
   * An image for someone who reads the lead's notes; one of the description for whoever sees the
   * lead, as its text; one nothing carries yet only for its uploader.
   * Anything else looks missing (TEN-3).
   */
  async open(actor: Actor, leadId: string, imageId: string, small: boolean): Promise<{ body: Readable }> {
    if (!isId(imageId)) throw notFound();
    const key = await this.tenantDb.run(this.leadAccess.scopeOf(actor), async (db) => {
      const lead = await this.leadAccess.requireVisible(actor, leadId, db);
      const image = await findImage(db, lead.tenantId, imageId);
      if (!image || image.leadId !== lead.id) throw notFound();
      const allowed = image.interactionId
        ? await this.leadAccess.seesNotesOf(actor, lead, db)
        : image.inDescription || image.uploaderId === actor.id;
      if (!allowed) throw notFound();
      return small ? image.thumbKey : image.storageKey;
    });
    return { body: await this.storage.get(key) };
  }

  /**
   * Puts this person's waiting images on the note they just wrote, inside its transaction. An id
   * that is not theirs, not for this lead, or already on a note refuses the whole note.
   */
  async attach(
    db: EntityManager,
    owned: { tenantId: string; leadId: string; uploaderId: string },
    interactionId: string,
    ids: string[] | undefined,
  ): Promise<number> {
    const unique = [...new Set(ids ?? [])];
    if (unique.length === 0) return 0;
    if (unique.length > NOTE_IMAGE_RULES.perNote || (await attachImages(db, owned, interactionId, unique)) !== unique.length)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
    return unique.length;
  }

  /** Deletes stored files once their rows are gone; a file left behind is only wasted space. */
  async forget(keys: string[]): Promise<void> {
    await this.storage
      .remove(keys)
      .catch((error: unknown) => this.logger.warn(`Could not remove note images: ${String(error)}`));
  }

  /** Uploads nothing carried within a day go (called by the scheduler, per GA). */
  async removeWaiting(tenantId: string, now: Date): Promise<number> {
    const keys = await this.tenantDb.run({ tenantId }, (db) =>
      removeWaitingImages(db, tenantId, new Date(now.getTime() - NOTE_IMAGE_RULES.waitingMs)),
    );
    await this.forget(keys);
    return keys.length / 2;
  }
}
