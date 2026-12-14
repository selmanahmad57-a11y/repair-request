import { sendDueReminders } from "@/lib/appointments/service";
import { rejectUnauthorizedJob } from "@/lib/jobs/auth";

/**
 * F6 — tâche planifiée : rappel du rendez-vous au client et au garage, appointment.reminder_hours_before heures avant
 * (un seul rappel par rendez-vous). Appelée par le planificateur de l'hébergeur (ex. toutes les 15 minutes) avec
 * « Authorization: Bearer CRON_SECRET ».
 */
export async function POST(request: Request): Promise<Response> {
  return rejectUnauthorizedJob(request) ?? Response.json({ reminded: await sendDueReminders() });
}
