import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import { isId } from '../../../common/pagination.js';
import { Role } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { ObjectStorage } from '../../../core/storage/object-storage.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { PlanLimitsService } from '../../tenants/tenants.api.js';
import { chatScope } from '../shared/chat.access.js';
import {
  cleanFileName,
  MAX_FILE_BYTES,
  MAX_FILES,
  sniffFile,
  utf8FileName,
} from './chat-files.rules.js';
import {
  deleteUnsent,
  fileForReader,
  insertFile,
  isCurrentMember,
  storageUsed,
} from './chat-files.queries.js';
import type { ChatFileInfo, UploadedFile } from './chat-files.types.js';

const MB = 1024 * 1024;

/**
 * Realtime slice C4, K8 (decided 14/11/2026): files and images in chat, kept in object storage.
 * Uploads go to one conversation and wait there until a message carries them; the API streams them
 * back only to someone who may read that message.
 */
@Injectable()
export class ChatFilesService {
  private readonly logger = new Logger(ChatFilesService.name);

  constructor(
    private readonly tenantDb: TenantDb,
    private readonly storage: ObjectStorage,
    private readonly planLimits: PlanLimitsService,
  ) {}

  async upload(
    actor: Actor,
    conversationId: string,
    files: UploadedFile[],
  ): Promise<{ items: ChatFileInfo[] }> {
    const scope = chatScope(actor);
    if (!this.storage.enabled)
      throw new ApiException(
        HttpStatus.SERVICE_UNAVAILABLE,
        ErrorCode.StorageUnavailable,
      );
    if (files.length === 0 || files.length > MAX_FILES)
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.ChatTooManyFiles,
      );
    const checked = files.map((file) => {
      if (file.size > MAX_FILE_BYTES)
        throw new ApiException(
          HttpStatus.PAYLOAD_TOO_LARGE,
          ErrorCode.ChatFileTooLarge,
        );
      const originalName = utf8FileName(file.originalname);
      const type = sniffFile(file.buffer, originalName);
      if (!type)
        throw new ApiException(
          HttpStatus.UNSUPPORTED_MEDIA_TYPE,
          ErrorCode.ChatFileType,
        );
      const id = randomUUID();
      return {
        id,
        name: cleanFileName(originalName),
        size: file.size,
        contentType: type.contentType,
        kind: type.kind,
        key: `t/${scope.tenantId}/chat/${conversationId}/${id}`,
        buffer: file.buffer,
      };
    });

    // Membership and the plan's storage limit first; no network call inside a transaction
    await this.tenantDb.run(scope, async (db) => {
      if (!isId(conversationId)) throw notFound();
      if (!(await isCurrentMember(db, conversationId, actor.id)))
        throw notFound();
      const { storageMb } = await this.planLimits.limits(scope, db);
      if (storageMb !== null && storageMb !== undefined) {
        const used = await storageUsed(db, scope.tenantId);
        const adding = checked.reduce((sum, file) => sum + file.size, 0);
        if (used + adding > storageMb * MB)
          throw new ApiException(
            HttpStatus.CONFLICT,
            ErrorCode.PlanStorageLimit,
          );
      }
    });

    for (const file of checked)
      await this.storage.put(file.key, file.buffer, file.contentType);
    try {
      await this.tenantDb.run(scope, async (db) => {
        for (const file of checked)
          await insertFile(db, scope.tenantId, {
            ...file,
            conversationId,
            uploaderId: actor.id,
          });
      });
    } catch (error) {
      await this.storage
        .remove(checked.map((file) => file.key))
        .catch(() => undefined);
      throw error;
    }
    return {
      items: checked.map(({ id, name, size, contentType, kind }) => ({
        id,
        name,
        size,
        contentType,
        kind,
      })),
    };
  }

  /**
   * A file for someone who may read it: a member who can see its message, the uploader before it is
   * sent, or the GA head (K3; reading the conversation is what gets audited).
   */
  async open(
    actor: Actor,
    fileId: string,
  ): Promise<{ file: ChatFileInfo; body: Readable }> {
    const scope = chatScope(actor);
    if (!isId(fileId)) throw notFound();
    const row = await this.tenantDb.run(scope, (db) =>
      fileForReader(db, fileId, actor.id),
    );
    if (!row) throw notFound();
    const sent = row.message_seq !== null;
    const allowed = sent
      ? (row.joined_seq !== null &&
          Number(row.message_seq) > Number(row.joined_seq)) ||
        actor.roles.includes(Role.GAD)
      : row.uploader_id === actor.id;
    if (!allowed) throw notFound();
    return {
      file: {
        id: row.id,
        name: row.name,
        size: row.size,
        contentType: row.content_type,
        kind: row.kind,
      },
      body: await this.storage.get(row.storage_key),
    };
  }

  /** Uploads never sent within a day go, across every GA (called by the scheduler). */
  async removeUnsent(tenantId: string, now: Date): Promise<number> {
    const keys = await this.tenantDb.run({ tenantId }, (db) =>
      deleteUnsent(db, tenantId, new Date(now.getTime() - 24 * 3_600_000)),
    );
    await this.storage
      .remove(keys)
      .catch((error: unknown) =>
        this.logger.warn(`Could not remove files: ${String(error)}`),
      );
    return keys.length;
  }
}
