import { compact, freeText, when } from './crm-format.rules.js';
import type { CrmToolContext } from './crm-tools.tool.js';

/** AI-4 GENERAL: the user's day, as on the "Hôm nay" panel. */
export async function myDay(ctx: CrmToolContext): Promise<string> {
  const day = await ctx.services.work.today(ctx.actor);
  const allowed = await ctx.services.gate.clients([
    ...day.care.premiumDue.map((item) => item.clientId),
    ...day.care.birthdays.map((item) => item.clientId),
  ]);
  const taskLine = (task: { title: string; dueAt: Date | string }) =>
    compact({ title: freeText(ctx.names, task.title), due: when(task.dueAt) });
  return JSON.stringify(
    compact({
      today: day.today,
      overdueTasks: day.tasks.overdue.slice(0, 20).map(taskLine),
      todayTasks: day.tasks.today.slice(0, 20).map(taskLine),
      leadCounts: day.leads,
      newLeadsToday: day.newLeadsToday,
      premiumDueThisWeek: day.care.premiumDue
        .filter((item) => allowed.has(item.clientId))
        .map((item) =>
          compact({
            client: ctx.names.tokenFor('K', item.clientId, item.name),
            policy: ctx.names.tokenFor('P', item.policyNo, item.policyNo),
            date: item.date,
            amountVnd: item.amountVnd,
          }),
        ),
      birthdaysThisWeek: day.care.birthdays
        .filter((item) => allowed.has(item.clientId))
        .map((item) =>
          compact({
            client: ctx.names.tokenFor('K', item.clientId, item.name),
            date: item.date,
            isToday: item.isToday || null,
          }),
        ),
    }),
  );
}
