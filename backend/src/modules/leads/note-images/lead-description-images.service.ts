import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import { afterCommit } from '../../../core/persistence/after-commit.js';
import {
  descriptionImages,
  describeWithImages,
  removeDescriptionImages,
} from './lead-description-images.queries.js';
import { NOTE_IMAGE_RULES } from './lead-note-images.rules.js';
import { LeadNoteImagesService } from './lead-note-images.service.js';

export interface DescriptionImagesChange {
  addImageIds?: string[];
  removeImageIds?: string[];
}

/**
 * Decided 26/12/2026 (owner): the customer's description holds images beside its text. Whoever may
 * change the description adds and removes them, whoever sees the lead sees them, as with the text.
 */
@Injectable()
export class LeadDescriptionImagesService {
  constructor(private readonly images: LeadNoteImagesService) {}

  /**
   * Adds and removes the images a saved description names, inside its transaction, and tells `log`
   * how many there were and are. What to add and what to remove, never the whole list, so two people
   * saving at once do not drop each other's images. An id to add that is not this person's waiting
   * upload for this lead refuses the whole change; one to remove that is already gone is no error.
   */
  async change(
    db: EntityManager,
    owned: { tenantId: string; leadId: string; uploaderId: string },
    { addImageIds, removeImageIds }: DescriptionImagesChange,
    log: (field: string, before: number, after: number) => void,
  ): Promise<void> {
    const add = [...new Set(addImageIds ?? [])];
    const remove = [...new Set(removeImageIds ?? [])];
    if (add.length === 0 && remove.length === 0) return;
    const before = (await descriptionImages(db, owned)).length;
    const keys = remove.length > 0 ? await removeDescriptionImages(db, owned, remove) : [];
    const after = before - keys.length / 2 + add.length;
    if (
      add.length > 0 &&
      (after > NOTE_IMAGE_RULES.perDescription || (await describeWithImages(db, owned, add)) !== add.length)
    )
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
    // The files go only once the rows are gone for good
    if (keys.length > 0) afterCommit(db, () => this.images.forget(keys));
    if (add.length > 0 || keys.length > 0) log('descriptionImages', before, after);
  }
}
