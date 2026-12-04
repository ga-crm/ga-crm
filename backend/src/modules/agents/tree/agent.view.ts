import type { Agent } from '../shared/agent.entities.js';

const managerNameOf = (agent: Agent, names: ReadonlyMap<string, string>) =>
  agent.managerCode ? (names.get(agent.managerCode) ?? null) : null;

/** A row of the agent directory. */
export function toListItem(agent: Agent, names: ReadonlyMap<string, string>) {
  return {
    agentCode: agent.agentCode,
    name: agent.name,
    rank: agent.rank,
    managerCode: agent.managerCode,
    managerName: managerNameOf(agent, names),
    status: agent.status,
  };
}

/** A node of the tree screen, with the account linked to the agent if any. */
export function toTreeItem(agent: Agent, userId: string | null) {
  return {
    agentCode: agent.agentCode,
    name: agent.name,
    rank: agent.rank,
    managerCode: agent.managerCode,
    ancestors: agent.ancestors,
    depth: agent.depth,
    status: agent.status,
    userId,
  };
}

/** One agent; `personal` adds birth date and phone (AGT-6). */
export function toAgentDetail(
  agent: Agent,
  names: ReadonlyMap<string, string>,
  personal: boolean,
) {
  return {
    agentCode: agent.agentCode,
    name: agent.name,
    rank: agent.rank,
    managerCode: agent.managerCode,
    managerName: managerNameOf(agent, names),
    managerFixed: agent.managerFixed,
    ancestors: agent.ancestors,
    depth: agent.depth,
    status: agent.status,
    gender: agent.gender,
    startDate: agent.startDate,
    endDate: agent.endDate,
    officeCode: agent.officeCode,
    ...(personal && { dob: agent.dob, phone: agent.phone }),
  };
}
