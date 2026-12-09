/* JLJ ShipFuse — CSP-Safe Client Controller (zero eval, zero inline styles, zero innerHTML XSS) */
(function () {
  'use strict';

  var STORAGE_THEME = 'jlj-theme';
  var STORAGE_KEY = 'shipfuse_license_key';
  var STORAGE_TIER = 'shipfuse_license_tier';
  var STORAGE_SEEN = 'shipfuse_seen_v1';

  function getStoredLicenseKey() {
    try {
      return localStorage.getItem(STORAGE_KEY) || '';
    } catch (_e) {
      return '';
    }
  }

  function setTheme(next) {
    if (next !== 'light' && next !== 'dark') return;
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem(STORAGE_THEME, next);
    } catch (_e) {}
  }

  function initTheme() {
    var saved = 'light';
    try {
      var s = localStorage.getItem(STORAGE_THEME);
      if (s === 'light' || s === 'dark') saved = s;
    } catch (_e) {}
    document.documentElement.setAttribute('data-theme', saved);

    document.querySelectorAll('.theme-opt[data-set-theme]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setTheme(btn.getAttribute('data-set-theme'));
      });
    });
  }

  function initCopyButtons() {
    document.querySelectorAll('button[data-copy-text]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var text = btn.getAttribute('data-copy-text') || '';
        if (!text || !navigator.clipboard) return;
        navigator.clipboard.writeText(text).then(function () {
          var prev = btn.textContent;
          btn.textContent = 'Copied';
          setTimeout(function () {
            btn.textContent = prev;
          }, 1600);
        }).catch(function () {});
      });
    });
  }

  function apiHeaders() {
    var headers = { 'Content-Type': 'application/json' };
    var key = getStoredLicenseKey();
    if (key) {
      headers.Authorization = 'Bearer ' + key;
    }
    return headers;
  }

  function postJson(path, payload) {
    return fetch(path, {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify(payload)
    }).then(function (res) {
      return res.json().then(function (data) {
        return { status: res.status, ok: res.ok, data: data };
      });
    });
  }

  function pingTelemetry(eventName) {
    try {
      fetch('/api/v1/telemetry/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: eventName }),
        keepalive: true
      }).catch(function () {});
    } catch (_e) {}
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (typeof text === 'string') node.textContent = text;
    return node;
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function renderReport(container, report, subtitle) {
    if (!container || !report) return;
    clearNode(container);
    container.classList.remove('hidden');

    var header = el('div', 'report-header');
    var titleWrap = el('div');
    titleWrap.appendChild(el('strong', '', subtitle || 'Fuse Audit Receipt'));
    titleWrap.appendChild(
      el('div', 'scanner-meta', 'Stack: ' + (report.detectedStack && report.detectedStack.length ? report.detectedStack.join(', ') : 'general') + ' · Tier: ' + report.tierApplied)
    );
    header.appendChild(titleWrap);

    var verdictCls =
      report.verdict === 'SHIP_READY'
        ? 'verdict-badge verdict-ship'
        : report.verdict === 'WARN'
          ? 'verdict-badge verdict-warn'
          : 'verdict-badge verdict-nogo';
    header.appendChild(el('span', verdictCls, report.verdict.replace('_', ' ')));
    container.appendChild(header);

    function formatUsd(val) {
      return '$' + Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    var kpis = el('div', 'kpi-row');
    var items = [
      { label: 'Fuse Score', value: String(report.score) + '/100' },
      { label: 'Findings', value: String(report.findings ? report.findings.length : 0) },
      { label: 'Blast Radius / hr', value: formatUsd(report.blastRadius ? report.blastRadius.hourlyUsd : 0) },
      { label: 'Blast Radius / day', value: formatUsd(report.blastRadius ? report.blastRadius.dailyUsd : 0) }
    ];
    items.forEach(function (item) {
      var box = el('div', 'kpi-box');
      box.appendChild(el('div', 'kpi-label', item.label));
      box.appendChild(el('div', 'kpi-value', item.value));
      kpis.appendChild(box);
    });
    container.appendChild(kpis);

    if (report.categories) {
      var fuseBar = el('div', 'fuse-strip');
      ['COST', 'SUPA', 'PAY', 'APP', 'LIVE'].forEach(function (cat) {
        var c = report.categories[cat];
        if (!c) return;
        var st = c.status || 'SAFE';
        var pill = el('span', 'fuse-pill fuse-' + st.toLowerCase(), cat + ': ' + st);
        fuseBar.appendChild(pill);
      });
      container.appendChild(fuseBar);
    }

    if (!report.findings || report.findings.length === 0) {
      container.appendChild(el('div', 'status-banner', 'All checked fuses passed. 0 vulnerabilities detected.'));
      return;
    }

    var list = el('div', 'finding-list');
    report.findings.forEach(function (f) {
      var card = el('div', 'finding-item');
      var top = el('div', 'finding-top');
      top.appendChild(el('span', 'sev-pill sev-' + f.severity, f.severity));
      top.appendChild(el('span', 'tag', f.ruleId));
      top.appendChild(el('span', 'finding-title', f.title));
      card.appendChild(top);

      card.appendChild(el('div', 'scanner-meta', f.filePath + ':' + f.line));
      card.appendChild(el('p', 'finding-msg', f.message));
      if (f.snippet) {
        card.appendChild(el('pre', 'code-block', f.snippet));
      }
      if (f.fixPrompt) {
        var promptLabel = el('div', 'field-label', f.gated ? 'Remediation Upgrade' : 'AI Fix Prompt');
        card.appendChild(promptLabel);
        if (f.gated) {
          var upBox = el('div', 'upgrade-inline');
          String(f.fixPrompt).split('\n').forEach(function (line) {
            var trimmed = line.trim();
            if (!trimmed) return;
            var urlMatch = trimmed.match(/^(.*?)(https:\/\/buy\.polar\.sh\/[^\s]+)$/);
            if (urlMatch) {
              var row = el('div', 'upgrade-inline-row');
              row.appendChild(el('span', '', urlMatch[1].replace(/:\s*$/, ' ')));
              var a = el('a', 'btn btn-primary btn-sm', 'Unlock on Polar');
              a.href = urlMatch[2];
              a.target = '_blank';
              a.rel = 'noopener noreferrer';
              row.appendChild(a);
              upBox.appendChild(row);
            } else {
              upBox.appendChild(el('div', 'scanner-meta', trimmed));
            }
          });
          card.appendChild(upBox);
        } else {
          card.appendChild(el('pre', 'code-block', f.fixPrompt));
        }
      }
      if (f.patchSnippet) {
        card.appendChild(el('div', 'field-label', 'Patch Snippet'));
        card.appendChild(el('pre', 'code-block', f.patchSnippet));
      }
      list.appendChild(card);
    });
    container.appendChild(list);
  }

  function showError(container, msg) {
    if (!container) return;
    clearNode(container);
    container.classList.remove('hidden');
    container.appendChild(el('div', 'status-banner', msg));
  }

  function initHomeScanner() {
    var form = document.getElementById('scan-url-form');
    var input = document.getElementById('scan-url-input');
    var demoBtn = document.getElementById('scan-demo-btn');
    var resultBox = document.getElementById('scan-result');
    if (!form || !input || !resultBox) return;

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var target = input.value.trim();
      if (!target) {
        showError(resultBox, 'Enter an https:// URL to run a live fuse check.');
        return;
      }
      showError(resultBox, 'Running passive SSRF-protected scan...');
      postJson('/api/v1/scan-url', { url: target })
        .then(function (res) {
          if (!res.ok || !res.data.ok) {
            showError(resultBox, res.data.error || 'Live scan failed.');
            return;
          }
          renderReport(resultBox, res.data.report, 'Live URL Receipt · ' + res.data.scannedOrigin);
        })
        .catch(function () {
          showError(resultBox, 'Network error while contacting ShipFuse scanner.');
        });
    });

    if (demoBtn) {
      demoBtn.addEventListener('click', function () {
        showError(resultBox, 'Running sample SaaS circuit-breaker audit...');
        var demoFiles = [
          {
            path: 'app/api/chat/route.ts',
            content:
              "import OpenAI from 'openai';\nconst openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });\nexport async function POST(req: Request) {\n  const { prompt } = await req.json();\n  const res = await openai.chat.completions.create({ model: 'gpt-4o', messages: [{ role: 'user', content: prompt }] });\n  return Response.json(res);\n}"
          },
          {
            path: 'supabase/migrations/001_init.sql',
            content:
              'CREATE TABLE public.invoices (id uuid PRIMARY KEY, user_id uuid, amount int);\nCREATE POLICY "open_read" ON public.invoices FOR SELECT USING (true);'
          },
          {
            path: 'app/api/webhooks/stripe/route.ts',
            content:
              "export async function POST(req: Request) {\n  const event = await req.json();\n  if (event.type === 'checkout.session.completed') {\n    return Response.json({ ok: true });\n  }\n  return Response.json({ ok: true });\n}"
          },
          {
            path: 'app/actions/upgrade.ts',
            content:
              "'use server';\nexport async function grantPlan(userId: string) {\n  await db.users.update({ where: { id: userId }, data: { isPro: true } });\n}"
          }
        ];
        postJson('/api/v1/scan-files', { files: demoFiles })
          .then(function (res) {
            if (!res.ok || !res.data.ok) {
              showError(resultBox, res.data.error || 'Demo audit failed.');
              return;
            }
            renderReport(resultBox, res.data.report, 'Sample Vulnerable SaaS Receipt');
          })
          .catch(function () {
            showError(resultBox, 'Demo audit failed.');
          });
      });
    }
  }

  function initCodeAuditorTool(cfg) {
    var form = document.getElementById(cfg.formId);
    var input = document.getElementById(cfg.inputId);
    var sampleBtn = document.getElementById(cfg.sampleBtnId);
    var resultBox = document.getElementById(cfg.resultId);
    if (!form || !input || !resultBox) return;

    if (sampleBtn) {
      sampleBtn.addEventListener('click', function () {
        input.value = cfg.sampleCode;
      });
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var code = input.value;
      if (!code.trim()) {
        showError(resultBox, 'Paste source code or click Load Vulnerable Sample first.');
        return;
      }
      pingTelemetry('file_drop');
      postJson('/api/v1/scan-files', {
        files: [{ path: cfg.virtualPath, content: code }]
      })
        .then(function (res) {
          if (!res.ok || !res.data.ok) {
            showError(resultBox, res.data.error || 'Audit failed.');
            return;
          }
          renderReport(resultBox, res.data.report, cfg.title + ' · ' + cfg.virtualPath);
        })
        .catch(function () {
          showError(resultBox, 'Network error during audit.');
        });
    });
  }

  function initBillShockTool() {
    var form = document.getElementById('tool-bill-form');
    var modelEl = document.getElementById('bill-model');
    var rpmRange = document.getElementById('bill-rpm-range');
    var rpmInput = document.getElementById('bill-rpm');
    var inTok = document.getElementById('bill-in-tokens');
    var outTok = document.getElementById('bill-out-tokens');
    var outHour = document.getElementById('bill-hourly');
    var outDay = document.getElementById('bill-daily');
    var outMonth = document.getElementById('bill-monthly');
    var outMeta = document.getElementById('bill-meta');
    if (!form || !modelEl || !rpmInput || !outHour) return;

    function compute() {
      var rpm = Number(rpmInput.value || 100);
      var inputTokens = Number(inTok ? inTok.value : 1500);
      var outputTokens = Number(outTok ? outTok.value : 2000);
      postJson('/api/v1/bill-shock', {
        model: modelEl.value,
        requestsPerMinute: rpm,
        inputTokens: inputTokens,
        outputTokens: outputTokens
      })
        .then(function (res) {
          if (!res.ok || !res.data.ok) return;
          var est = res.data.estimate;
          outHour.textContent = '$' + Number(est.hourlyUsd).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          outDay.textContent = '$' + Number(est.dailyUsd).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          outMonth.textContent = '$' + Number(est.dailyUsd * 30).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          if (outMeta) {
            outMeta.textContent =
              est.model.displayName +
              ' · ' +
              est.requestsPerHour.toLocaleString('en-US') +
              ' req/hr · $' +
              est.costPerRequestUsd.toFixed(5) +
              '/req';
          }
        })
        .catch(function () {});
    }

    if (rpmRange) {
      rpmRange.addEventListener('input', function () {
        rpmInput.value = rpmRange.value;
        compute();
      });
    }
    rpmInput.addEventListener('input', function () {
      if (rpmRange) rpmRange.value = rpmInput.value;
      compute();
    });
    modelEl.addEventListener('change', compute);
    if (inTok) inTok.addEventListener('change', compute);
    if (outTok) outTok.addEventListener('change', compute);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      compute();
    });
    compute();
  }

  function initCursorRulesTool() {
    var form = document.getElementById('tool-cursor-form');
    var mdcOut = document.getElementById('cursor-mdc-out');
    var claudeOut = document.getElementById('claude-md-out');
    var copyMdc = document.getElementById('copy-mdc-btn');
    var copyClaude = document.getElementById('copy-claude-btn');
    if (!form || !mdcOut || !claudeOut) return;

    function generate() {
      var boxes = form.querySelectorAll('input[name="stack"]:checked');
      var stack = [];
      boxes.forEach(function (b) {
        stack.push(b.value);
      });
      postJson('/api/v1/cursor-rules', { stack: stack })
        .then(function (res) {
          if (!res.ok || !res.data.ok) return;
          mdcOut.textContent = res.data.cursorMdc || '';
          claudeOut.textContent = res.data.claudeMd || '';
        })
        .catch(function () {});
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      generate();
    });
    form.querySelectorAll('input[name="stack"]').forEach(function (cb) {
      cb.addEventListener('change', generate);
    });

    if (copyMdc) {
      copyMdc.addEventListener('click', function () {
        if (navigator.clipboard) {
          navigator.clipboard.writeText(mdcOut.textContent || '');
          copyMdc.textContent = 'Copied';
          pingTelemetry('export_download');
        }
      });
    }
    if (copyClaude) {
      copyClaude.addEventListener('click', function () {
        if (navigator.clipboard) {
          navigator.clipboard.writeText(claudeOut.textContent || '');
          copyClaude.textContent = 'Copied';
          pingTelemetry('export_download');
        }
      });
    }
    generate();
  }

  function initLicenseVerifier() {
    var form = document.getElementById('license-form');
    var input = document.getElementById('license-key-input');
    var status = document.getElementById('license-status');
    if (!form || !input || !status) return;

    var existing = getStoredLicenseKey();
    if (existing) {
      input.value = existing;
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var key = input.value.trim();
      if (!key) {
        status.textContent = 'Enter a Polar.sh license key.';
        status.classList.remove('hidden');
        return;
      }
      status.textContent = 'Verifying license key with Polar.sh...';
      status.classList.remove('hidden');
      postJson('/api/v1/license/verify', { key: key })
        .then(function (res) {
          if (res.data && res.data.valid) {
            try {
              localStorage.setItem(STORAGE_KEY, key);
              localStorage.setItem(STORAGE_TIER, res.data.tier);
            } catch (_e) {}
            status.textContent = 'Active: ' + (res.data.productName || res.data.tier) + ' (' + res.data.tier + ')';
          } else {
            status.textContent = 'Key status: ' + ((res.data && res.data.status) || 'invalid');
          }
        })
        .catch(function () {
          status.textContent = 'Unable to reach license verification endpoint.';
        });
    });
  }

  function initCheckoutTracking() {
    document.querySelectorAll('a[data-checkout="1"]').forEach(function (link) {
      link.addEventListener('click', function () {
        pingTelemetry('checkout_click');
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initTheme();
    initCopyButtons();
    initHomeScanner();
    initBillShockTool();
    initCursorRulesTool();
    initLicenseVerifier();
    initCheckoutTracking();

    initCodeAuditorTool({
      formId: 'tool-rls-form',
      inputId: 'tool-rls-input',
      sampleBtnId: 'tool-rls-sample',
      resultId: 'tool-rls-result',
      virtualPath: 'supabase/migrations/001_schema.sql',
      title: 'Supabase RLS Audit',
      sampleCode:
        'CREATE TABLE public.orders (\n  id uuid PRIMARY KEY,\n  user_id uuid NOT NULL,\n  total_cents int NOT NULL\n);\n\nCREATE POLICY "anyone_can_read" ON public.orders FOR SELECT USING (true);'
    });

    initCodeAuditorTool({
      formId: 'tool-stripe-form',
      inputId: 'tool-stripe-input',
      sampleBtnId: 'tool-stripe-sample',
      resultId: 'tool-stripe-result',
      virtualPath: 'app/api/webhooks/stripe/route.ts',
      title: 'Stripe / Polar Webhook Audit',
      sampleCode:
        "export async function POST(req: Request) {\n  const body = await req.json();\n  const { price, credits } = body;\n  if (body.type === 'checkout.session.completed') {\n    await db.credits.add({ price, credits });\n  }\n  return Response.json({ received: true });\n}"
    });

    initCodeAuditorTool({
      formId: 'tool-secret-form',
      inputId: 'tool-secret-input',
      sampleBtnId: 'tool-secret-sample',
      resultId: 'tool-secret-result',
      virtualPath: 'src/lib/env.ts',
      title: 'Secret Leak Redactor',
      sampleCode:
        'export const NEXT_PUBLIC_STRIPE_KEY = "' + 'sk_' + 'live_demo9999888877776666";\nexport const DATABASE_URL = "postgres://admin:SuperSecretPass123@db.example.com:5432/app";'
    });

    initCodeAuditorTool({
      formId: 'tool-nextjs-form',
      inputId: 'tool-nextjs-input',
      sampleBtnId: 'tool-nextjs-sample',
      resultId: 'tool-nextjs-result',
      virtualPath: 'app/actions/billing.ts',
      title: 'Next.js Server Action Audit',
      sampleCode:
        "'use server';\nimport OpenAI from 'openai';\nconst openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });\nexport async function updateCredits(userId: string, prompt: string) {\n  await db.users.update({ where: { id: userId }, data: { credits: 999 } });\n  return openai.chat.completions.create({ model: 'gpt-4o', messages: [{ role: 'user', content: prompt }] });\n}"
    });

    try {
      if (localStorage.getItem(STORAGE_SEEN)) {
        pingTelemetry('returning_visit');
      } else {
        localStorage.setItem(STORAGE_SEEN, '1');
      }
    } catch (_e) {}
  });
})();
