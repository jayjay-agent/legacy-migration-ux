export const TARGET_AGENT_ID = 'agent-shop-assistant';

const agents = Object.freeze([
  Object.freeze({
    id: TARGET_AGENT_ID,
    name: 'Shop assistant',
    tools: Object.freeze(['Algolia Search', 'Display results']),
    memory: true,
    status: 'Published',
    lastUsed: '2 hours ago',
    updated: 'Yesterday',
  }),
  Object.freeze({
    id: 'agent-product-guide',
    name: 'Product guide',
    tools: Object.freeze(['Algolia Search']),
    memory: false,
    status: 'Draft',
    lastUsed: '3 days ago',
    updated: '2 days ago',
  }),
  Object.freeze({
    id: 'agent-order-helper',
    name: 'Order helper',
    tools: Object.freeze(['Order lookup']),
    memory: true,
    status: 'Published',
    lastUsed: '5 days ago',
    updated: '4 days ago',
  }),
  Object.freeze({
    id: 'agent-style-adviser',
    name: 'Style adviser',
    tools: Object.freeze(['Catalog search', 'Recommendations']),
    memory: true,
    status: 'Published',
    lastUsed: '1 week ago',
    updated: '6 days ago',
  }),
  Object.freeze({
    id: 'agent-support-concierge',
    name: 'Support concierge',
    tools: Object.freeze([]),
    memory: false,
    status: 'Draft',
    lastUsed: 'Not used yet',
    updated: '1 week ago',
  }),
]);

export function findAgent(agentId) {
  return agents.find((agent) => agent.id === agentId) ?? null;
}

export function filterAgents(query) {
  const normalizedQuery = query.trim().toLocaleLowerCase();

  if (!normalizedQuery) {
    return agents;
  }

  return agents.filter(({ id, name }) =>
    `${name} ${id}`.toLocaleLowerCase().includes(normalizedQuery),
  );
}
