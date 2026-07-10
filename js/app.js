import { TARGET_AGENT_ID, filterAgents, findAgent } from './data.js';
import { ROUTES, matchRoute, navigate, subscribeToRouteChanges } from './router.js';
import {
  MIGRATION_STATUS,
  clearMigrationStatus,
  createMigrationStore,
} from './state.js';

const UPGRADE_COPY = Object.freeze({
  title: 'Upgrade this agent to the new Algolia Search tool',
  description:
    "This agent is using the legacy search tool. Upgrading moves it to Algolia's MCP-powered search foundation, giving the agent better index selection, richer filtering behavior, and automatic access to future search improvements.",
  benefits: Object.freeze([
    'Unified search foundation: Agent Studio uses the same Algolia MCP search tool customers can use directly, so improvements to MCP flow into agents automatically.',
    'Smarter index selection: AI-generated index descriptions help the agent choose the right index at the right time.',
    'Better guided shopping experiences: Agents can search available facet values, not just product hits, to help users narrow by brand, category, size, color, and other filters.',
    'More search control: AI Search Settings unlock facets, pagination, retrieved attributes, response fields, distinct, and custom parameters.',
  ]),
  warningTitle: 'Check your integration before publishing',
  warningDescription:
    'This can be a breaking change if your integration expects the legacy search tool name or behavior. Test the upgraded agent before publishing. You can roll back while legacy search is still available.',
  confirm: 'Upgrade agent',
});

const ROLLBACK_COPY = Object.freeze({
  title: 'Use the legacy search tool for this agent?',
  description:
    'This agent will stop using the new Algolia Search tool and return to the legacy search behavior.',
  benefits: Object.freeze([]),
  warningTitle: 'AI Search Settings will no longer apply',
  warningDescription:
    'Settings that only work with the new Algolia Search tool will be ignored until this agent is upgraded again.',
  confirm: 'Use legacy search tool',
});

const MIGRATION_TRANSITIONS = Object.freeze({
  upgrade: Object.freeze({
    from: MIGRATION_STATUS.legacy,
    to: MIGRATION_STATUS.upgraded,
    copy: UPGRADE_COPY,
  }),
  rollback: Object.freeze({
    from: MIGRATION_STATUS.upgraded,
    to: MIGRATION_STATUS.legacy,
    copy: ROLLBACK_COPY,
  }),
});

let migrationStore;
let cleanupCurrentView = () => {};

function getRequiredElement(container, selector) {
  const element = container.querySelector(selector);

  if (!element) {
    throw new Error(`The prototype is missing the required element: ${selector}`);
  }

  return element;
}

function cloneTemplate(templateId) {
  const template = document.getElementById(templateId);

  if (!(template instanceof HTMLTemplateElement)) {
    throw new Error(`The prototype is missing the required template: #${templateId}`);
  }

  return template.content.cloneNode(true);
}

function makeElement(tagName, { className, text, attributes = {} } = {}) {
  const element = document.createElement(tagName);

  if (className) {
    element.className = className;
  }

  if (text !== undefined) {
    element.textContent = text;
  }

  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }

  return element;
}

function renderToolBadges(toolNames) {
  if (toolNames.length === 0) {
    return makeElement('span', { text: 'None' });
  }

  const wrapper = makeElement('span', {
    className: 'tool-count',
    attributes: { 'aria-label': toolNames.join(', ') },
  });
  wrapper.append(
    makeElement('span', {
      className: 'search-mini',
      attributes: { 'aria-hidden': 'true' },
    }),
    makeElement('span', {
      text: `${toolNames.length} ${toolNames.length === 1 ? 'tool' : 'tools'}`,
      attributes: { 'aria-hidden': 'true' },
    }),
  );

  return wrapper;
}

function createAgentRow(agent) {
  const row = makeElement('tr');
  const nameCell = makeElement('td');
  const nameContent = makeElement('span');
  nameContent.append(
    makeElement('strong', { text: agent.name }),
    makeElement('small', { text: agent.id }),
  );

  if (agent.id === TARGET_AGENT_ID) {
    const agentLink = makeElement('a', {
      className: 'agent-link',
      attributes: {
        href: ROUTES.configureAgent(agent.id),
        'data-agent-id': agent.id,
      },
    });
    agentLink.append(
      makeElement('span', { className: 'agent-icon', text: 'SA' }),
      nameContent,
    );
    nameCell.append(agentLink);
  } else {
    const staticName = makeElement('div', { className: 'agent-link' });
    staticName.append(
      makeElement('span', {
        className: 'agent-icon agent-icon--violet',
        text: agent.name.slice(0, 2).toLocaleUpperCase(),
      }),
      nameContent,
    );
    nameCell.append(staticName);
  }

  const toolsCell = makeElement('td');
  toolsCell.append(renderToolBadges(agent.tools));

  const memoryCell = makeElement('td', { text: agent.memory ? 'On' : 'Off' });
  const statusCell = makeElement('td');
  statusCell.append(
    makeElement('span', {
      className: `badge ${agent.status === 'Published' ? 'badge--green' : 'badge--grey'}`,
      text: agent.status,
    }),
  );

  const lastUsedCell = makeElement('td', { text: agent.lastUsed });
  const updatedCell = makeElement('td', { text: agent.updated });
  const actionsCell = makeElement('td');
  actionsCell.append(
    makeElement('button', {
      className: 'icon-button',
      text: '•••',
      attributes: {
        type: 'button',
        disabled: '',
        'aria-label': `${agent.name} actions (unavailable in this prototype)`,
      },
    }),
  );

  row.append(
    nameCell,
    toolsCell,
    memoryCell,
    statusCell,
    lastUsedCell,
    updatedCell,
    actionsCell,
  );
  return row;
}

function renderAgentRows(tableBody, query) {
  const matchingAgents = filterAgents(query);

  if (matchingAgents.length === 0) {
    const emptyRow = makeElement('tr');
    const emptyCell = makeElement('td', {
      attributes: { colspan: '7' },
    });
    emptyCell.append(
      makeElement('strong', { text: 'No matching agents' }),
      makeElement('span', { text: 'Try adjusting your search.' }),
    );
    emptyRow.append(emptyCell);
    tableBody.replaceChildren(emptyRow);
    return;
  }

  tableBody.replaceChildren(...matchingAgents.map(createAgentRow));
}

function renderAgentsList(root) {
  const fragment = cloneTemplate('agents-list-template');
  root.replaceChildren(fragment);

  const searchInput = getRequiredElement(root, '#agent-search');
  const tableBody = getRequiredElement(root, '#agents-table-body');

  renderAgentRows(tableBody, searchInput.value);

  const handleSearch = () => renderAgentRows(tableBody, searchInput.value);
  const handleAgentSelection = (event) => {
    const trigger = event.target.closest('[data-agent-id]');

    if (!trigger || !tableBody.contains(trigger)) {
      return;
    }

    const { agentId } = trigger.dataset;
    if (agentId === TARGET_AGENT_ID) {
      event.preventDefault();
      navigate(ROUTES.configureAgent(agentId));
    }
  };

  searchInput.addEventListener('input', handleSearch);
  tableBody.addEventListener('click', handleAgentSelection);

  cleanupCurrentView = () => {
    searchInput.removeEventListener('input', handleSearch);
    tableBody.removeEventListener('click', handleAgentSelection);
  };
  document.title = 'Agents · Agent Studio';
}

function setMigrationBadgeState(badge, migrationStatus) {
  const isLegacy = migrationStatus === MIGRATION_STATUS.legacy;
  badge.textContent = isLegacy ? 'Legacy search' : 'New search tool';
  badge.classList.toggle('badge--orange', isLegacy);
  badge.classList.toggle('badge--accent', !isLegacy);
}

function setPopoverVisibility(toolActions, popover, isOpen, { restoreFocus = false } = {}) {
  toolActions.setAttribute('aria-expanded', String(isOpen));
  popover.hidden = !isOpen;

  if (!isOpen && restoreFocus && document.contains(toolActions)) {
    queueMicrotask(() => toolActions.focus());
  }
}

function configureDialog(dialog, mode) {
  const copy = MIGRATION_TRANSITIONS[mode].copy;
  const title = getRequiredElement(dialog, '#migration-dialog-title');
  const description = getRequiredElement(dialog, '#migration-dialog-description');
  const benefits = getRequiredElement(dialog, '#migration-benefits');
  const benefitsList = getRequiredElement(benefits, 'ul');
  const warningTitle = getRequiredElement(dialog, '#migration-warning-title');
  const warningDescription = getRequiredElement(dialog, '#migration-warning-copy');
  const confirm = getRequiredElement(dialog, '#migration-confirm');

  title.textContent = copy.title;
  description.textContent = copy.description;
  benefits.hidden = copy.benefits.length === 0;
  benefitsList.replaceChildren(
    ...copy.benefits.map((benefit) => {
      const item = makeElement('li');
      item.append(
        makeElement('span', {
          className: 'check-icon',
          text: '✓',
          attributes: { 'aria-hidden': 'true' },
        }),
        makeElement('span', { text: benefit }),
      );
      return item;
    }),
  );
  warningTitle.textContent = copy.warningTitle;
  warningDescription.textContent = copy.warningDescription;
  confirm.textContent = copy.confirm;
}

function renderAgentConfiguration(root, agent) {
  const fragment = cloneTemplate('agent-config-template');
  root.replaceChildren(fragment);

  const backButton = getRequiredElement(root, '#back-to-agents');
  const migrationAlert = getRequiredElement(root, '#migration-alert');
  const upgradeButton = getRequiredElement(root, '#upgrade-agent');
  const migrationBadge = getRequiredElement(root, '#migration-badge');
  const supportingCopy = getRequiredElement(root, '#tool-supporting-copy');
  const toolActions = getRequiredElement(root, '#tool-actions');
  const actionsPopover = getRequiredElement(root, '#tool-actions-popover');
  const rollbackAction = getRequiredElement(root, '#rollback-action');
  const dialog = getRequiredElement(root, '#migration-dialog');
  const dialogCancel = getRequiredElement(dialog, '#migration-cancel');
  const dialogConfirm = getRequiredElement(dialog, '#migration-confirm');
  let activeDialogMode = null;
  let dialogInvoker = null;

  const migrationStatus = migrationStore.getMigrationStatus();
  const isLegacy = migrationStatus === MIGRATION_STATUS.legacy;

  migrationAlert.hidden = !isLegacy;
  upgradeButton.disabled = !isLegacy;
  setMigrationBadgeState(migrationBadge, migrationStatus);
  supportingCopy.hidden = isLegacy;
  toolActions.hidden = isLegacy;
  toolActions.disabled = isLegacy;

  const dismissDialog = ({ restoreFocus = true } = {}) => {
    const invoker = dialogInvoker;
    activeDialogMode = null;
    dialogInvoker = null;

    if (dialog.open) {
      dialog.close();
    }

    if (restoreFocus && invoker && document.contains(invoker)) {
      queueMicrotask(() => invoker.focus());
    }
  };

  const openDialog = (mode, invoker) => {
    const currentStatus = migrationStore.getMigrationStatus();
    const transition = MIGRATION_TRANSITIONS[mode];

    if (!transition || currentStatus !== transition.from || activeDialogMode || dialog.open) {
      return;
    }

    configureDialog(dialog, mode);
    activeDialogMode = mode;
    dialogInvoker = invoker;

    try {
      dialog.showModal();
      requestAnimationFrame(() => dialogCancel.focus());
    } catch {
      activeDialogMode = null;
      dialogInvoker = null;
    }
  };

  const handleBack = () => navigate(ROUTES.agents);
  const handleUpgrade = () => openDialog('upgrade', upgradeButton);
  const handleToolActions = () => {
    if (migrationStore.getMigrationStatus() !== MIGRATION_STATUS.upgraded) {
      return;
    }

    setPopoverVisibility(toolActions, actionsPopover, actionsPopover.hidden);
  };
  const handleRollback = () => {
    if (migrationStore.getMigrationStatus() !== MIGRATION_STATUS.upgraded) {
      return;
    }

    setPopoverVisibility(toolActions, actionsPopover, false);
    openDialog('rollback', toolActions);
  };
  const handleDialogCancel = (event) => {
    event.preventDefault();
    dismissDialog();
  };
  const handleNativeDialogClose = () => {
    if (!activeDialogMode) {
      return;
    }

    dismissDialog();
  };
  const handleDialogKeydown = (event) => {
    if (event.key !== 'Tab') {
      return;
    }

    const focusableElements = [
      getRequiredElement(dialog, '.dialog-close'),
      dialogCancel,
      dialogConfirm,
    ].filter((element) => !element.disabled);
    const firstElement = focusableElements[0];
    const lastElement = focusableElements.at(-1);

    if (event.shiftKey && document.activeElement === firstElement) {
      event.preventDefault();
      lastElement.focus();
    } else if (!event.shiftKey && document.activeElement === lastElement) {
      event.preventDefault();
      firstElement.focus();
    }
  };
  const handleDialogConfirm = (event) => {
    event.preventDefault();
    const mode = activeDialogMode;
    const currentStatus = migrationStore.getMigrationStatus();
    const transition = MIGRATION_TRANSITIONS[mode];

    if (!transition || currentStatus !== transition.from) {
      return;
    }

    dialogConfirm.disabled = true;
    migrationStore.setMigrationStatus(transition.to);
    dismissDialog({ restoreFocus: false });
    render(matchRoute());
  };
  const handleDocumentClick = (event) => {
    if (
      actionsPopover.hidden ||
      toolActions.contains(event.target) ||
      actionsPopover.contains(event.target)
    ) {
      return;
    }

    setPopoverVisibility(toolActions, actionsPopover, false, { restoreFocus: true });
  };
  const handleDocumentKeydown = (event) => {
    if (event.key === 'Escape' && !actionsPopover.hidden && !dialog.open) {
      event.preventDefault();
      setPopoverVisibility(toolActions, actionsPopover, false, { restoreFocus: true });
    }
  };

  backButton.addEventListener('click', handleBack);
  upgradeButton.addEventListener('click', handleUpgrade);
  toolActions.addEventListener('click', handleToolActions);
  rollbackAction.addEventListener('click', handleRollback);
  dialogCancel.addEventListener('click', handleDialogCancel);
  dialogConfirm.addEventListener('click', handleDialogConfirm);
  dialog.addEventListener('cancel', handleDialogCancel);
  dialog.addEventListener('close', handleNativeDialogClose);
  dialog.addEventListener('keydown', handleDialogKeydown);
  document.addEventListener('click', handleDocumentClick);
  document.addEventListener('keydown', handleDocumentKeydown);

  cleanupCurrentView = () => {
    backButton.removeEventListener('click', handleBack);
    upgradeButton.removeEventListener('click', handleUpgrade);
    toolActions.removeEventListener('click', handleToolActions);
    rollbackAction.removeEventListener('click', handleRollback);
    dialogCancel.removeEventListener('click', handleDialogCancel);
    dialogConfirm.removeEventListener('click', handleDialogConfirm);
    dialog.removeEventListener('cancel', handleDialogCancel);
    dialog.removeEventListener('close', handleNativeDialogClose);
    dialog.removeEventListener('keydown', handleDialogKeydown);
    document.removeEventListener('click', handleDocumentClick);
    document.removeEventListener('keydown', handleDocumentKeydown);
  };
  document.title = `${agent.name} · Agent Studio`;
}

function renderNotFound(root, route) {
  const section = makeElement('main', {
    className: 'not-found-view',
    attributes: { 'aria-labelledby': 'not-found-title' },
  });
  const title = makeElement('h1', {
    text: route.name === 'agent-config' ? 'Agent not found' : 'Page not found',
    attributes: { id: 'not-found-title' },
  });
  const description = makeElement('p', {
    text:
      route.name === 'agent-config'
        ? "We couldn't find that agent in this research prototype."
        : "We couldn't find that page in this research prototype.",
  });
  const backButton = makeElement('button', {
    className: 'button button--primary',
    text: 'Back to agents',
    attributes: { type: 'button' },
  });
  const handleBack = () => navigate(ROUTES.agents);

  backButton.addEventListener('click', handleBack);
  section.append(title, description, backButton);
  root.replaceChildren(section);

  cleanupCurrentView = () => backButton.removeEventListener('click', handleBack);
  document.title = 'Not found · Agent Studio';
}

function render(route) {
  const root = document.getElementById('app');

  if (!root) {
    throw new Error('The prototype is missing its #app root.');
  }

  cleanupCurrentView();
  cleanupCurrentView = () => {};

  if (route.name === 'agents') {
    renderAgentsList(root);
    return;
  }

  if (route.name === 'agent-config' && route.agentId === TARGET_AGENT_ID) {
    const agent = findAgent(route.agentId);

    if (agent) {
      renderAgentConfiguration(root, agent);
      return;
    }
  }

  renderNotFound(root, route);
}

function boot() {
  const url = new URL(window.location.href);

  if (url.searchParams.get('reset') === '1') {
    clearMigrationStatus();
    window.history.replaceState(null, '', ROUTES.agents);
  }

  migrationStore = createMigrationStore();
  subscribeToRouteChanges(render);
  render(matchRoute());
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
