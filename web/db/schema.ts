import {sqliteTable,text,integer,index,primaryKey} from 'drizzle-orm/sqlite-core';
export const tournaments=sqliteTable('tournaments',{
 id:text('id').primaryKey(),owner:text('owner').notNull(),title:text('title').notNull(),data:text('data').notNull(),revision:integer('revision').notNull().default(1),updatedAt:text('updated_at').notNull()
},t=>[index('tournaments_owner_idx').on(t.owner)]);

export const driveConnections=sqliteTable('drive_connections',{
 tour:text('tour').primaryKey(),owner:text('owner').notNull(),token:text('token').notNull(),
 folder:text('folder').notNull().default(''),folderName:text('folder_name').notNull().default(''),
 updatedAt:text('updated_at').notNull()
});
export const driveOauth=sqliteTable('drive_oauth',{
 id:text('id').primaryKey(),tour:text('tour').notNull(),owner:text('owner').notNull(),
 verifier:text('verifier').notNull(),cookieHash:text('cookie_hash').notNull(),expires:integer('expires').notNull()
});
export const sheetAssignments=sqliteTable('sheet_assignments',{
 id:text('id').primaryKey(),tour:text('tour').notNull(),div:text('div').notNull(),match:text('match').notNull(),
 email:text('email').notNull(),createdBy:text('created_by').notNull()
},t=>[index('sheet_assignment_email_idx').on(t.email,t.tour)]);
export const centralSheets=sqliteTable('central_sheets',{
 id:text('id').primaryKey(),tour:text('tour').notNull(),div:text('div').notNull(),match:text('match').notNull(),
 version:integer('version').notNull(),data:text('data').notNull(),finalized:integer('finalized').notNull(),
 actor:text('actor').notNull(),requestId:text('request_id').notNull(),updatedAt:text('updated_at').notNull()
});
export const sheetHistory=sqliteTable('sheet_history',{
 requestId:text('request_id').primaryKey(),sheetId:text('sheet_id').notNull(),version:integer('version').notNull(),
 actor:text('actor').notNull(),data:text('data').notNull(),finalized:integer('finalized').notNull(),createdAt:text('created_at').notNull()
});
export const driveJobs=sqliteTable('drive_jobs',{
 id:text('id').primaryKey(),tour:text('tour').notNull(),sheetId:text('sheet_id').notNull(),version:integer('version').notNull(),
 data:text('data').notNull(),status:text('status').notNull().default('pending'),attempts:integer('attempts').notNull().default(0),
 nextAttempt:integer('next_attempt').notNull().default(0),leaseUntil:integer('lease_until').notNull().default(0),
 leaseId:text('lease_id').notNull().default(''),fileId:text('file_id').notNull().default(''),folder:text('folder').notNull(),
 owner:text('owner').notNull(),error:text('error').notNull().default(''),createdAt:text('created_at').notNull()
},t=>[index('drive_jobs_pending_idx').on(t.status,t.nextAttempt)]);

export const accountPlans=sqliteTable('account_plans',{userId:text('user_id').primaryKey(),role:text('role').notNull().default('user'),paidUntil:integer('paid_until').notNull().default(0)});
export const ctvCodes=sqliteTable('ctv_codes',{tour:text('tour').primaryKey(),codeHash:text('code_hash').notNull().unique(),generation:integer('generation').notNull().default(1),enabled:integer('enabled').notNull().default(1)});
export const ctvMembers=sqliteTable('ctv_members',{tour:text('tour').notNull(),userId:text('user_id').notNull(),generation:integer('generation').notNull()},t=>[primaryKey({columns:[t.tour,t.userId]})]);
export const ctvAttempts=sqliteTable('ctv_attempts',{userId:text('user_id').primaryKey(),windowStart:integer('window_start').notNull(),attempts:integer('attempts').notNull()});
export const liveMatchState=sqliteTable('live_match_state',{tour:text('tour').notNull(),div:text('div').notNull(),match:text('match').notNull(),data:text('data').notNull(),revision:integer('revision').notNull(),updatedAt:integer('updated_at').notNull()},t=>[primaryKey({columns:[t.tour,t.div,t.match]})]);
