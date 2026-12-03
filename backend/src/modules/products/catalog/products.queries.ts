import { In } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { Product } from '../shared/product.entities.js';

/** Every product, hidden ones too, by name. */
export function allProducts(db: EntityManager): Promise<Product[]> {
  return db.getRepository(Product).find({ order: { nameNorm: 'ASC' } });
}

/** The products shown to GA users, by name. */
export function shownProducts(db: EntityManager): Promise<Product[]> {
  return db
    .getRepository(Product)
    .find({ where: { active: true }, order: { nameNorm: 'ASC' } });
}

/** The products with these codes, hidden ones too. */
export function productsByCode(
  db: EntityManager,
  codes: string[],
): Promise<Product[]> {
  return db.getRepository(Product).findBy({ productCode: In(codes) });
}

export async function insertProduct(
  db: EntityManager,
  values: Partial<Product>,
): Promise<void> {
  await db.getRepository(Product).insert(values);
}

/** How many rows changed: 0 when no product has this code. */
export async function updateProduct(
  db: EntityManager,
  code: string,
  values: Partial<Product>,
): Promise<number> {
  const result = await db
    .getRepository(Product)
    .update({ productCode: code }, values);
  return result.affected ?? 0;
}
