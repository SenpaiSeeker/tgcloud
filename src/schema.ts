// This example keeps its state in tgcloud kv (`ctx.session`), so there are no tables yet.
// Add a Drizzle-like schema here when you need SQL:
//
//   import { table, integer, text } from 'sdk/db';
//   export const users = table('users', {
//     id: integer('id').primaryKey({ autoIncrement: true }),
//     name: text('name').notNull(),
//   });
//
// Then: npm run deploy (build + push), npx tgcloud migrate.
export {};
