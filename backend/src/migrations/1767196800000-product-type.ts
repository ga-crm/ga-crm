import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Module `products`. Decided 09/12/2026 (owner): the customer's category file gives each product a
 * code by its type ("Loại sản phẩm") and name; one name may be sold as a main product and as "song
 * hành bảo vệ", under two codes. The type is kept as the insurer writes it, apart from `category`,
 * which decides the benefit group (COV-3).
 */
export class ProductType1767196800000 implements MigrationInterface {
  name = 'ProductType1767196800000';

  async up(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE products ADD COLUMN product_type text;`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE products DROP COLUMN product_type;`);
  }
}
