# Supplier Portal Week 2

The portal includes Supplier Profile at `/supplier/profile` and Product Catalog at `/supplier/products`.

For a standalone preview, run `npm run dev` from `client/` and open `/supplier-preview.html` for the profile or `/supplier-preview.html?screen=products` for the catalog.

The standalone preview uses sample data held in memory and resets on reload. Portal screens call the supplier API and display loading, error, and retry states.

## Backend status

The Prisma schema adds `SupplierProfile` and `Product` with unique user and TIN fields. An additive MySQL migration is provided under `server/prisma/migrations/20261219000000_supplier_catalog/`. It has not been applied to a database. The Prisma client must be generated after schema changes.

`GET /api/products` lists active, in-stock products from verified suppliers with search and pagination. Zod schemas for profile, product, and pagination input are in `server/src/validation/supplier.validation.js` and have standalone tests.

The supplier profile and product handlers remain unimplemented. Their existing routes return 501. Access-control work and the shared role schema require coordination before these operations can be used. The supplier list also needs to support the optional `status` query used by the UI. No live database or end-to-end supplier CRUD verification has been performed.

The [Postman collection](postman/supplier-week2.postman_collection.json) describes the requested contracts and distinguishes pending operations in its description.
