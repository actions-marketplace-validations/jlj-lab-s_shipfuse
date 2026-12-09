/**
 * JLJ ShipFuse — Local Rule Registry (37 Deterministic Rules across 4 Packs)
 *
 * To add a future stack pack (e.g., Firebase, Convex, Clerk):
 * 1. Create packages/core/src/rules/<stack>.ts exporting <STACK>_RULES
 * 2. Import and spread it into ALL_LOCAL_RULES below.
 */

import type { RuleDefinition } from '../types.js';
import { COST_RULES } from './cost.js';
import { SUPABASE_RULES } from './supabase.js';
import { PAYMENT_RULES } from './payments.js';
import { APP_RULES } from './app.js';

export { COST_RULES, SUPABASE_RULES, PAYMENT_RULES, APP_RULES };

export const ALL_LOCAL_RULES: readonly RuleDefinition[] = [
  ...COST_RULES,
  ...SUPABASE_RULES,
  ...PAYMENT_RULES,
  ...APP_RULES
];
