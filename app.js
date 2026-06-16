// Maps Dify node IDs (from the workflow YAML) to the edges that lead into
// them, so we can light up connectors as well as node cards.
const EDGES_INTO = {
  '1781008447345': ['0-1'],
  '1781008457763': ['1-2'],
  '1781008462541': ['2-3'],
  '1781023035678': ['3-4'],
  '1781023039209': ['3-5'],
  '1781023368222': ['4-6', '5-6'],
  '1781023593121': ['6-7'],
};

const form = document.getElementById('topic-form');
const input = document.getElementById('topic-input');
const runBtn = document.getElementById('run-btn');
const errorBanner = document.getElementById('error-banner');
const outputPanel = document.getElementById('output-panel');
const outputText = document.getElementById('output-text');
const outputStats = document.getElementById('output-stats');
const copyBtn = document.getElementById('copy-btn');
const downloadBtn = document.getElementById('download-btn');
const nodeDetail = document.getElementById('node-detail');
const nodeDetailTitle = document.getElementById('node-detail-title');
const nodeDetailText = document.getElementById('node-detail-text');
const nodeDetailClose = document.getElementById('node-detail-close');

const nodeOutputs = {};

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const topic = input.value.trim();
  if (!topic) return;
  runWorkflow(topic);
});

nodeDetailClose.addEventListener('click', () => { nodeDetail.hidden = true; });

document.querySelectorAll('.expand-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const card = btn.closest('.node-card');
    const id = card.dataset.node;
    const title = card.querySelector('h3').textContent;
    nodeDetailTitle.textContent = `${title} — output`;
    nodeDetailText.textContent = nodeOutputs[id] || '(no output captured)';
    nodeDetail.hidden = false;
    nodeDetail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
});

function resetPipeline() {
  document.querySelectorAll('.node-card').forEach((card) => {
    delete card.dataset.state;
    const status = card.querySelector('.node-status');
    status.dataset.state = 'idle';
    status.textContent = 'queued';
    const btn = card.querySelector('.expand-btn');
    if (btn) btn.hidden = true;
  });
  document.querySelectorAll('.connector, .b-path').forEach((el) => {
    delete el.dataset.state;
  });
  errorBanner.hidden = true;
  outputPanel.hidden = true;
  nodeDetail.hidden = true;
  Object.keys(nodeOutputs).forEach((k) => delete nodeOutputs[k]);
}

function setRunning(isRunning) {
  runBtn.disabled = isRunning;
  runBtn.textContent = isRunning ? 'Running\u2026' : 'Run pipeline';
}

function showError(message) {
  errorBanner.textContent = message;
  errorBanner.hidden = false;
}

function markEdges(edgeIds, state) {
  edgeIds.forEach((id) => {
    document.querySelectorAll(`[data-edge="${id}"]`).forEach((el) => {
      el.dataset.state = state;
    });
  });
}

function cardFor(nodeId) {
  return document.querySelector(`.node-card[data-node="${nodeId}"]`);
}

function onNodeStarted(evt) {
  const nodeId = evt?.data?.node_id;
  const card = cardFor(nodeId);
  if (!card) return;
  card.dataset.state = 'running';
  const status = card.querySelector('.node-status');
  status.dataset.state = 'running';
  status.textContent = 'running';
  const edges = EDGES_INTO[nodeId];
  if (edges) markEdges(edges, 'active');
}

function onNodeFinished(evt) {
  const data = evt?.data || {};
  const nodeId = data.node_id;
  const card = cardFor(nodeId);
  if (!card) return;
  const failed = data.status === 'failed';
  card.dataset.state = failed ? 'error' : 'done';
  const status = card.querySelector('.node-status');
  status.dataset.state = failed ? 'error' : 'done';
  status.textContent = failed ? 'failed' : 'done';
  const edges = EDGES_INTO[nodeId];
  if (edges) markEdges(edges, failed ? 'active' : 'done');

  const text = extractText(data.outputs);
  if (text) {
    nodeOutputs[nodeId] = text;
    const btn = card.querySelector('.expand-btn');
    if (btn) btn.hidden = false;
  }
}

function extractText(outputs) {
  if (!outputs) return '';
  if (typeof outputs === 'string') return outputs;
  if (typeof outputs.text === 'string') return outputs.text;
  const firstString = Object.values(outputs).find((v) => typeof v === 'string');
  return firstString || '';
}

function onWorkflowFinished(evt) {
  const data = evt?.data || {};
  const text = extractText(data.outputs) || '(The workflow finished without a text output \u2014 check the Output node\u2019s variable name.)';
  outputText.textContent = text;
  const stats = [];
  if (typeof data.total_steps === 'number') stats.push(`${data.total_steps} steps`);
  if (typeof data.total_tokens === 'number') stats.push(`${data.total_tokens} tokens`);
  if (typeof data.elapsed_time === 'number') stats.push(`${data.elapsed_time.toFixed(1)}s elapsed`);
  outputStats.textContent = stats.join(' \u00b7 ');
  outputPanel.hidden = false;
  if (data.status === 'failed') {
    showError(data.error ? `Workflow failed: ${data.error}` : 'Workflow failed.');
  }
  outputPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function dispatch(evt) {
  switch (evt.event) {
    case 'node_started':
      onNodeStarted(evt);
      break;
    case 'node_finished':
      onNodeFinished(evt);
      break;
    case 'workflow_finished':
      onWorkflowFinished(evt);
      break;
    case 'error':
      showError(evt?.message || evt?.data?.error || 'The workflow reported an error.');
      break;
    default:
      // workflow_started, text_chunk, ping, workflow_paused: no UI action needed here.
      break;
  }
}

async function runWorkflow(topic) {
  resetPipeline();
  setRunning(true);

  try {
    const res = await fetch('/api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ research_topic: topic }),
    });

    if (!res.ok || !res.body) {
      let detail = '';
      try {
        const errJson = await res.json();
        detail = errJson.error || errJson.detail || '';
      } catch {
        detail = await res.text().catch(() => '');
      }
      showError(detail || `Request failed (${res.status}).`);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop();
      for (const part of parts) consumeBlock(part);
    }
    if (buffer.trim()) consumeBlock(buffer);
  } catch (err) {
    showError(`Connection interrupted: ${err.message}`);
  } finally {
    setRunning(false);
  }
}

function consumeBlock(block) {
  for (const line of block.split('\n')) {
    if (!line.startsWith('data:')) continue;
    const jsonStr = line.slice(5).trim();
    if (!jsonStr) continue;
    try {
      dispatch(JSON.parse(jsonStr));
    } catch {
      // Ignore malformed/partial chunks.
    }
  }
}

copyBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(outputText.textContent);
    copyBtn.textContent = 'Copied';
    setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1400);
  } catch {
    showError('Could not copy to clipboard.');
  }
});

downloadBtn.addEventListener('click', () => {
  const blob = new Blob([outputText.textContent], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'research-proposal.txt';
  a.click();
  URL.revokeObjectURL(url);
});
