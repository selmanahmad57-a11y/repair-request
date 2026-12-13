import { and, eq, lt, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { rateLimitHits } from "@/lib/db/schema";
import { getServerEnv } from "@/lib/env";
import { hashSubject } from "./hash";

export { hashSubject } from "./hash";

export interface RateLimitRule {
  /** Action limitée, ex. « request.create ». */
  action: string;
  /** Nombre maximal d'actions par sujet dans la fenêtre. */
  limit: number;
  windowMinutes: number;
}

/**
 * Consomme une unité si le sujet est sous la limite ; renvoie false sinon (rien n'est alors enregistré).
 * Vérification et enregistrement en une seule requête, dans une transaction qui purge aussi
 * les enregistrements sortis de la fenêtre (aucune IP, même hachée, n'est gardée au-delà).
 */
export async function consumeRateLimit(rule: RateLimitRule, subject: string): Promise<boolean> {
  const db = getDb();
  const subjectHash = hashSubject(subject, Buffer.from(getServerEnv().RATE_LIMIT_IP_SECRET, "base64"));
  const windowStart = sql`now() - make_interval(mins => ${rule.windowMinutes})`;
  const [, inserted] = await db.batch([
    db.delete(rateLimitHits).where(and(eq(rateLimitHits.action, rule.action), lt(rateLimitHits.createdAt, windowStart))),
    db.execute(sql`
      insert into ${rateLimitHits} (action, subject_hash)
      select ${rule.action}, ${subjectHash}
      where (
        select count(*) from ${rateLimitHits}
        where action = ${rule.action} and subject_hash = ${subjectHash} and created_at >= ${windowStart}
      ) < ${rule.limit}
      returning id`),
  ]);
  return inserted.rows.length > 0;
}
